"""
tools/finance_people.py — the finance decision makers of each company on Zac's Mail list (Zac, 15 Dec 2026: "when a
company gets sent there we will search for any related finance decision makers"). The letter goes to a person, not
"The Finance Director".

From public sources only, each person with where they came from:
  * Companies House officers: current directors and the company secretary (a filed occupation with a finance title is
    named as such), and finance directors who left (the company has the role);
  * the company's own website: its team / leadership pages (a few pages, robots.txt respected — sourcer/website.py);
  * news headlines naming a finance appointment at the company (Google News RSS — sourcer/news.py).
No search engine, no AI, no LinkedIn fetching, no emails or phone numbers. The best pick (people.choose_finance_contact)
heads the list; the managing director follows as the fallback addressee.

    python3 tools/finance_people.py --lists lists.json --tracked tracked.json --domains domains.json \
        --cache finance_people_cache.json --out finance_people.json --max 40

Kept per company: {checked, best, people: [{name, role, source, url}], clues}; looked at again after RETRY_DAYS.
Prints counts only (the companies are his Mail list; the people are people).
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import date, timedelta

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from sourcer import companies_house, news, people, roles, website  # noqa: E402

RETRY_DAYS = 30
CH = "https://find-and-update.company-information.service.gov.uk/company/{number}/officers"


def _load(path: str, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError, TypeError):
        return default


def mail_list(lists: dict) -> list[str]:
    """Company numbers on the Mail list ("post"), newest first."""
    on = [(n, v) for n, v in (lists or {}).items() if isinstance(v, dict) and v.get("list") == "post"]
    return [n for n, _ in sorted(on, key=lambda x: str(x[1].get("at", "")), reverse=True)]


# New FD & PE (29 Dec 2026, Zac: "have it naming the new FD etc with a LinkedIn link"): a lead with a new finance
# director in the news or an FD advert in the last FD_DAYS, whose alert names no one, is looked up too — after the Mail list
FD_KINDS = ("news_fd", "hiring_fd", "new_fd")
FD_DAYS = 60


def fd_companies(alerts: dict, tracked: dict, today: date) -> list[str]:
    """Tracked companies with a recent unnamed new-FD alert, newest first."""
    since = (today - timedelta(days=FD_DAYS)).isoformat()
    items = [a for a in (alerts or {}).get("items") or [] if isinstance(a, dict)]
    named = {a.get("company_number") for a in items if a.get("kind") == "new_fd" and a.get("person")}
    hits = sorted((a for a in items if a.get("kind") in FD_KINDS and str(a.get("at") or "") >= since
                   and a.get("company_number") in tracked and a.get("company_number") not in named),
                  key=lambda a: str(a.get("at") or ""), reverse=True)
    return list(dict.fromkeys(a["company_number"] for a in hits))


def due(entry, today: date) -> bool:
    if not entry:
        return True
    try:
        return date.fromisoformat(entry.get("checked", "2000-01-01")) < today - timedelta(days=RETRY_DAYS)
    except ValueError:
        return True


def decision_makers(number: str, officers: list[dict], former: list[dict], site: dict, news_people: list[dict]) -> dict:
    """{best, people, clues} from what each source gave — pure, no network."""
    site_people = site.get("people") or []
    best = people.choose_finance_contact(officers, [], site_people, qualified=site.get("qualified") or [], news_people=news_people)
    out: list[dict] = []

    def add(name: str, role: str, source: str, url: str = "") -> None:
        if not name or any(people.same_person(p["name"], name) for p in out):
            return
        out.append({"name": name, "role": role, "source": source, "url": url})

    if best:
        add(best["name"], best.get("role") or "Finance", best.get("source") or "", CH.format(number=number) if "Companies House" in (best.get("source") or "") else site.get("website") or "")
    officers_url = CH.format(number=number)
    for o in officers:   # a finance occupation on the register
        if o["role"] != "Company Secretary" and people.is_finance_title(o.get("occupation") or ""):
            add(o["name"], o["occupation"], "Companies House occupation", officers_url)
    for p in site_people:
        add(p.get("name", ""), p.get("title") or p.get("role") or "", "company website", site.get("website") or "")
    for p in news_people:
        add(p.get("name", ""), p.get("title", ""), f"news, {p.get('date', '')}".rstrip(", "), "")
    for o in officers:   # the company secretary — often the FD in a mid-market private company
        if o["role"] == "Company Secretary":
            add(o["name"], "Company secretary (often finance)", "Companies House", officers_url)
    md = roles.pick_lead_director([o for o in officers if o["role"] != "Company Secretary"])
    if md:
        add(md["name"], md.get("occupation") or "Director", "Companies House (fallback: the lead director)", officers_url)
    clues = [f"{f['occupation']} until {f['resigned_on']}" for f in former[:2]]   # the role exists; who holds it now?
    # the pick's confidence (Confirmed / Likely) goes with it: the page's one recipient rule (format.js mailRecipient)
    # weighs it against the confidence of the contact already on the company's record
    return {"best": {**out[0], "confidence": best.get("confidence") or ""} if out and best else None, "people": out[:6], "clues": clues}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lists", required=True)
    ap.add_argument("--tracked", default="")
    ap.add_argument("--domains", default="")
    ap.add_argument("--cache", default="")
    ap.add_argument("--out", required=True)
    ap.add_argument("--max", type=int, default=40)
    ap.add_argument("--alerts", default="", help="alerts.json: leads with an unnamed new FD are looked up after the Mail list")
    args = ap.parse_args()

    today = date.today()
    cache = dict((_load(args.cache, {}) or {}).get("companies", {}))
    tracked = _load(args.tracked, {})
    tracked = tracked.get("companies", tracked) if isinstance(tracked, dict) else {}
    names = {n: (v.get("name") if isinstance(v, dict) else v) or "" for n, v in tracked.items()}
    sites = {n: s.get("website") for n, s in ((_load(args.domains, {}) or {}).get("sites") or {}).items() if isinstance(s, dict) and s.get("website")}
    mail = mail_list(_load(args.lists, {}) or {})
    fds = [n for n in fd_companies(_load(args.alerts, {}) if args.alerts else {}, names, today) if n not in mail]
    on = mail + fds
    queue = [n for n in on if due(cache.get(n), today)]
    key = companies_house.get_api_key()
    found = failed = 0
    if not key:
        print(f"Finance people: no COMPANIES_HOUSE_API_KEY — skipped ({len(queue)} waiting)")
    for n in queue[:args.max] if key else []:
        try:
            officers, former = companies_house.get_officers_and_former(n, key)
            name = names.get(n) or ""
            site = website.look_up(n, name, hints=[sites[n]] if sites.get(n) else []) if name else website.no_site()
            news_people = news.appointments(name, today=today) if name else []
            got = decision_makers(n, officers, former, site, news_people)
        except Exception as e:  # noqa: BLE001 — one company never stops the run
            failed += 1
            print(f"  not read ({type(e).__name__})")
            continue
        cache[n] = {"checked": today.isoformat(), **got}
        found += bool(got["best"])
    # only the companies still on the Mail list, or with a recent new FD, are kept
    kept = {n: cache[n] for n in on if n in cache}
    json.dump({"made_at": today.isoformat(), "companies": kept}, open(args.out, "w"))
    print(f"Finance people: {len(mail)} on the Mail list, {len(fds)} with a new FD to name, {min(len(queue), args.max) if key else 0} looked up this run, "
          f"{found} with a named finance contact, {failed} failed; {max(0, len(queue) - args.max)} still to look up")


if __name__ == "__main__":
    main()
