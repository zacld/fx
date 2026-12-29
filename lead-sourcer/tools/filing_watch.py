"""Poll Companies House REST filing history. Keep cursors and unpublished alerts together."""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timedelta, timezone
import http.client
import json
import math
from pathlib import Path
import re
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sourcer import accounts, companies_house as ch, jobs
from tools import ch_alerts as alerts


class StopRun(Exception):
    """Stop before another request if time is up or the shared key is refused."""


class Incomplete(Exception):
    """Keep the company's old cursor for the next run."""


class Client:
    def __init__(self, key, seconds, state, opener=urllib.request.urlopen):
        self.key, self.state, self.opener = key, state, opener
        self.deadline = time.monotonic() + seconds
        self.calls = self.refusals = 0

    def __call__(self, path):
        if not self.key:
            raise StopRun("missing REST key")
        if self.state.get("retry_at", 0) > time.time():
            raise StopRun("REST cooldown")
        if time.monotonic() >= self.deadline:
            raise StopRun("time budget")
        ch._throttle()
        remaining = self.deadline - time.monotonic()
        if remaining <= 0:
            raise StopRun("time budget")
        req = urllib.request.Request(ch.CH_BASE + path, headers=ch._auth_header(self.key))
        self.calls += 1
        try:
            with self.opener(req, timeout=min(15, remaining)) as response:
                data = json.load(response)
                if not isinstance(data, dict):
                    raise Incomplete
                return data
        except urllib.error.HTTPError as e:
            e.close()
            if e.code in (401, 403, 429):
                self.refusals += 1
                if e.code == 429:
                    # Defer to a later run, including when Retry-After spans the next run.
                    self.state["retry_at"] = time.time() + max(300, alerts.retry_delay(e.headers))
                raise StopRun(f"HTTP {e.code}") from None
            raise Incomplete from None
        except (OSError, http.client.HTTPException, ValueError):
            raise Incomplete from None


def schedule(tracked, plan, companies, now):
    """Rotate the oldest checks first, reserving a share for both daily and weekly work."""
    ranked = list(dict.fromkeys(n for n in plan["ranked"] if n in tracked))
    priority = list(dict.fromkeys(n for n in plan["priority"] if n in tracked))
    fast = set(priority)
    daily = [n for n in ranked[:3000] if n not in fast]
    assigned = fast.union(daily)
    rest = [n for n in tracked if n not in assigned]

    def checked(n):
        return companies.get(n, {}).get("attempted", 0) or companies.get(n, {}).get("checked", 0)

    def tranche(pool, runs):
        size = math.ceil(len(pool) / runs)
        ordered = sorted(pool, key=checked)
        overdue = [n for n in ordered[size:] if checked(n) and now - checked(n) >= runs * 10800]
        return ordered[:size], overdue

    day, late_day = tranche(daily, 8)
    week, late_week = tranche(rest, 56)
    # Keep failed lookups due on the next run, after the normal tranches.
    planned = sorted(priority, key=checked) + day + week + late_day + late_week
    retries = [n for n in tracked if companies.get(n, {}).get("attempted")]
    return list(dict.fromkeys(planned + sorted(retries, key=checked)))


def new_filings(get, base, cursor, today):
    """Follow pages to the previous transaction. Bootstrap with the current call window."""
    start, filings, seen, head = 0, [], set(), None
    since = (today - timedelta(days=13)).isoformat()
    while True:
        page = get(f"{base}/filing-history?items_per_page=100&start_index={start}")
        items = page.get("items")
        if not isinstance(items, list):
            raise Incomplete
        for item in items:
            tx = item.get("transaction_id")
            if not tx or not alerts._day(item.get("date")):
                raise Incomplete
            head = head or tx
            if tx == cursor or (not cursor and item["date"] < since):
                return head or cursor, filings
            if tx not in seen:
                seen.add(tx)
                filings.append(item)
        start += len(items)
        if start >= page.get("total_count", start):
            return head or cursor, filings
        if not items:
            raise Incomplete


def words(s):
    return sorted(w for w in re.findall(r"[a-z0-9]+", (s or "").casefold())
                  if w not in {"mr", "mrs", "ms", "miss", "dr", "prof"})


def match(items, field, day, name=""):
    candidates = [x for x in items if (not day or x.get(field) == day)
                  and (not name or words(name) == words(x.get("name")))]
    if (day or name) and len(candidates) == 1:
        return candidates[0]
    return None


def stream_ids(kind, row, suffix=""):
    path = (row.get("links") or {}).get("self", "")
    return [f"{kind}:{x}{suffix}" for x in (path, path.split("/")[-1]) if x]


def credit_rows(items):
    for item in items:
        for holder in item.get("persons_entitled") or []:
            yield {**item, "name": holder.get("name", ""),
                   "classification": (item.get("classification") or {}).get("description", ""),
                   "particulars": (item.get("particulars") or {}).get("description", ""),
                   "floating_all": (item.get("particulars") or {}).get("floating_charge_covers_all")}


class Company:
    def __init__(self, number, name, get, today):
        self.number, self.name, self.get, self.today = number, name, get, today
        self.base, self.cache = f"/company/{number}", {}

    def register(self, section):
        if section not in self.cache:
            data = self.get(f"{self.base}/{section}?items_per_page=100")
            if not isinstance(data.get("items"), list):
                raise Incomplete
            self.cache[section] = data["items"]
        return self.cache[section]

    def charge(self, filing, base):
        tx = filing["transaction_id"]
        values = filing.get("description_values") or {}
        charges = self.register("charges")
        code = re.sub(r"\W", "", values.get("charge_code") or "")
        link = (filing.get("links") or {}).get("charge")
        hits = [c for c in charges if (code and re.sub(r"\W", "", c.get("charge_code") or "") == code)
                or (link and (c.get("links") or {}).get("self") == link)
                or any((t.get("links") or {}).get("filing", "").endswith("/" + tx) for t in (c.get("transactions") or []))]
        if not hits and link:
            hits = [{"links": {"self": link}}]
        if not hits and not code:
            hits = [c for c in charges if c.get("delivered_on") == filing["date"]]
        if len(hits) != 1:
            raise Incomplete
        row = hits[0]
        path = (row.get("links") or {}).get("self", "")
        if not re.fullmatch(self.base + r"/charges/[a-zA-Z0-9_-]+", path):
            raise Incomplete
        detail = {**row, **self.get(path)}
        detail["delivered_on"] = filing["date"]
        alert = alerts.classify({"resource_uri": path, "data": detail}, {self.number: self.name}, self.today)
        if not alert:
            return None
        ids = stream_ids("company-charges", row)
        if alert["kind"] == "new_charge":
            others = [c for c in charges if c.get("status") == "fully-satisfied"]
            moved = alerts.bank_switch(list(credit_rows([detail, *others])), self.today)
            if moved:
                ids.append(f"bank_switch:{self.number}:{moved[2][:10]}")
                alert.update(kind="bank_switch", title="Changed bank", detail=f"{moved[0]} → {moved[1]}", hot=True)
        return {**alert, **base, "stream_ids": ids}

    def classify(self, f):
        tx, form, day = f["transaction_id"], f.get("type"), f["date"]
        values = f.get("description_values") or {}
        base = {"id": f"filing-history:{tx}", "company_number": self.number, "company_name": self.name,
                "tracked": True, "at": day, "url": accounts.filing_document_url(self.number, f), "stream_ids": []}
        if form in ("AA", "SH01"):
            alert = alerts.filing_alert(base, f, self.today)
            return {**alert, **base, "stream_ids": [f"filing-history:{self.base}/filing-history/{tx}"]} if alert else None
        if form == "MR01":
            return self.charge(f, base)
        if form in ("AP01", "AP03", "TM01"):
            left = form == "TM01"
            role = "secretary" if form == "AP03" else "director"
            rows = [o for o in self.register("officers") if o.get("officer_role") == role]
            officer = match(rows, "resigned_on" if left else "appointed_on",
                            values.get("termination_date" if left else "appointment_date"),
                            values.get("officer_name"))
            if not officer:
                raise Incomplete
            occupation = officer.get("occupation") or ""
            if not alerts.FINANCE_DIRECTOR.search(occupation) or jobs.NOT_FD.search(occupation):
                if left:
                    return None
                return {**base, "kind": "new_director", "hot": False, "detail": occupation,
                        "title": "New company secretary" if role == "secretary" else "New director",
                        "stream_ids": stream_ids("company-officers", officer)}
            # named, as the stream names them (29 Dec 2026, Zac: "have it naming the new FD … with a LinkedIn link"):
            # the register is public; the name goes to the private store and the page, never the log
            who = alerts._person(officer.get("name") or "")
            based = (officer.get("country_of_residence") or "").strip().title()
            return {**base, "kind": "fd_left" if left else "new_fd", "hot": not left, "person": who, **({"based": based} if based and not left else {}),
                    "title": "Finance director left" if left else "New finance director",
                    "detail": f"{who} ({occupation})" if who else occupation,
                    "stream_ids": stream_ids("company-officers", officer, ":left" if left else "")}
        if form not in ("PSC01", "PSC02", "PSC05", "PSC07"):
            return None
        if form == "PSC07":
            return {**base, "kind": "owner_left", "title": "Person with significant control ceased",
                    "hot": False, "detail": "Cessation filed"}
        if form == "PSC05":
            return {**base, "kind": "psc_changed", "title": "Corporate controller details changed",
                    "hot": False, "detail": "Change of details filed"}
        individual = form == "PSC01"
        rows = [p for p in self.register("persons-with-significant-control")
                if (p.get("kind") or "").startswith("individual-" if individual else "corporate-")]
        name = (values.get("psc_name") or values.get("corporate_name") or values.get("corporate_entity_name")
                or values.get("person_name") or values.get("name") or "")
        psc = match(rows, "notified_on", values.get("notification_date") or values.get("notified_on"), name)
        if not psc and not name and len(rows) == 1 and rows[0].get("notified_on") == day:
            psc = rows[0]
        if psc and (psc.get("ceased_on") or psc.get("ceased")):
            return None
        owner = "" if individual else (psc or {}).get("name") or name
        backed = bool(owner and alerts.triggers.investor_owner([{"kind": "corporate", "name": owner}]))
        return {**base, "kind": "new_owner_individual" if individual else "new_owner_pe" if backed else "new_owner",
                "title": "New individual with significant control" if individual else "New corporate owner",
                "hot": backed, "detail": owner, "stream_ids": stream_ids("company-psc", psc or {})}


def watch(tracked, plan, state, existing, client, now):
    companies = state.setdefault("companies", {})
    queue = schedule(tracked, plan, companies, now.timestamp())
    report = {"checked": 0, "filings": 0, "errors": 0, "reason": "", "found": {}}
    # The checkpoint is written before publication. Replay anything the last upload missed.
    published = {a["id"] for a in existing if "stream_ids" in a}
    pending = {a["id"]: a for a in state.get("pending", []) if a["id"] not in published}
    for n in queue:
        company = Company(n, tracked[n], client, now.date())
        cursor = companies.get(n, {}).get("cursor")
        try:
            head, filings = new_filings(client, company.base, cursor, now.date())
            report["filings"] += len(filings)
            complete = True
            for filing in filings:
                try:
                    alert = company.classify(filing)
                except Incomplete:
                    complete = False
                    continue
                if alert and alert["id"] not in published:
                    pending[alert["id"]] = alert
            if not complete:
                raise Incomplete
        except StopRun as e:
            report["reason"] = str(e)
            break
        except Incomplete:
            companies.setdefault(n, {})["attempted"] = now.timestamp()
            report["errors"] += 1
            continue
        companies[n] = {"cursor": head, "checked": now.timestamp()}
        report["checked"] += 1

    state["pending"] = list(pending.values())
    report.update(requests=client.calls, refusals=client.refusals, waiting=len(queue) - report["checked"],
                  found=dict(Counter(a["kind"] for a in pending.values())))
    return alerts.merge_alerts(existing, pending.values()), report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seconds", type=int, default=780)
    args = parser.parse_args()
    tracked, plan, state, prior = [json.loads(Path(f"{name}.json").read_text())
                                   for name in ("tracked", "watch_plan", "filing_watch", "alerts")]
    # A marked company may have rolled off the current finder and filings lists.
    for number in plan["priority"]:
        if re.fullmatch(r"[A-Z0-9]{8}", number):
            tracked.setdefault(number, "")
    now = datetime.now(timezone.utc)
    ch.RATE_LIMIT_SECONDS = max(0.61, ch.RATE_LIMIT_SECONDS)
    client = Client(ch.get_api_key(), args.seconds, state)
    items, report = watch(tracked, plan, state, prior.get("items", []), client, now)
    alerts._save("filing_watch.json", state)
    alerts._save("watch_report.json", report)
    alerts._save("watch_alerts.json", {"made_at": now.isoformat(), "count": len(items), "items": items})
    print(f"Companies checked {report['checked']}, filings {report['filings']}, waiting {report['waiting']}, "
          f"errors {report['errors']}, refusals {report['refusals']}, requests {report['requests']}")
    print("Alerts by type:", report["found"])


if __name__ == "__main__":
    main()
