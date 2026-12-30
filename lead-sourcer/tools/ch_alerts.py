#!/usr/bin/env python3
"""
tools/ch_alerts.py — "ping me when…": Companies House's streaming feeds (officers, charges, owners, filings,
insolvency cases) read since the last run, turned into alerts for the companies on the Accounts and FX filings lists, plus new leads found in the
charges feed (a charge in favour of an FX provider or for trade finance proves FX activity — any company).

    CH_STREAM_KEY=… python3 tools/ch_alerts.py --tracked tracked.json --state stream.json --alerts alerts.json \
        --discoveries discoveries.json [--seconds 240] [--telegram]
    python3 tools/ch_alerts.py --alerts alerts.json --digest        # the 7am summary of the last 24 hours

Alerts:
  new_fd          a new director at a tracked company filed or named in the news as its finance director / CFO (hot;
                  at a company not on the lists, filed as FD / CFO: a discovery the finder checks first — FD_FINDS_MAX)
  new_director    a new director at a tracked company (role unknown: Companies House no longer shows occupations)
  director_left   a director resigned — a finance director leaving opens the door to the next one
  new_charge      new security for a named lender, a possible refinancing
  accounts_filed  annual accounts filed (an alert alone, a call reason only with FX evidence)
  charge_paid     a charge satisfied: a facility paid off or moved
  fx_charge       a charge in favour of an FX provider, or for trade finance / foreign exchange (hot; also a discovery
                  for a company not on the lists)
  new_owner       a new corporate owner (private-equity backed when the owner looks like a deal vehicle: hot)
  pe_debt         a new charge to a private-credit lender or a loan agency (the debt behind a buyout: hot; also a
                  discovery for a company not on the lists)
  hiring_fd       a finance director / CFO / head of finance advertised (--signals): a new FD arriving soon (hot; also a
                  discovery, by exact registered name, for a company not on the lists)
  hiring_treasury an advert giving the role treasury duties (executing FX, currency hedging, foreign-currency bank
                  accounts, group cash management, intercompany settlements): the money is run here
  director_abroad a new director whose country of residence is outside the UK (an overseas parent or expansion)
  shares_allotted new shares issued (a return of allotment, SH01): money coming in
  articles_changed new articles, share classes created / renamed / their rights varied: usually a funding round or deal
  funding_round   both of those within FUNDING_PAIR_DAYS (hot)
  bank_switch     an all-assets charge paid off and a new one to a different bank within SWITCH_DAYS (hot)
  auditor_changed an auditor resigned or was replaced: often before a sale, a deal or a bigger auditor
  year_end_changed the accounting year-end moved: often lining up with a new owner after a takeover
  insolvency      an insolvency / liquidation / administration filing or case: hold off (a reason not to progress)
  petition        a winding-up petition in the Gazette (--signals): hold off

Read-only on Companies House; free. Public repo: the log holds counts only. The alerts live on the dashboard (the
Accounts page's Alerts tab and its hot-alerts banner — Zac, 14 Nov 2026: "just have the alert on the dash"); Telegram
(TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID secrets) gets them too only if those are ever set. Nothing goes to anyone else.
"""

from __future__ import annotations

import argparse
import http.client
import base64
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from typing import Iterable, Optional

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

from sourcer import banks, jobs, companies_house, news, pe, triggers  # noqa: E402

STREAM_BASE = "https://stream.companieshouse.gov.uk"
STREAMS = {"officers": "/officers", "charges": "/charges", "psc": "/persons-with-significant-control",
           "filings": "/filings", "insolvency": "/insolvency-cases"}
RECENT_DAYS = 30            # an appointment, charge or change dated within this of the event counts as new
OWNER_RECENT_DAYS = 60
ALERTS_MAX = 2000
# A new finance director at a company not on the lists (30 Dec 2026, Zac: "go hard on the companies which have a new FD";
# the New FD & PE tab only ever saw the ~11,000 companies already on the lists, and the register rarely names an FD
# there): a director appointed with a finance director / CFO occupation, anywhere in the UK, is kept as an alert and a
# discovery — the finder checks it first (main.py NEW_FIRST_SOURCES) and keeps it only if it is sized for the desk with
# FX, when the alert shows on the tab. At most FD_FINDS_MAX of them on file, the newest.
FD_FINDS_MAX = 200
NEWS_CHECKS_MAX = 25        # new directors checked against the news a run (Google News RSS: keep it gentle)
FD_NEWS_DAYS = 150          # a news appointment this recent confirms the new director as the finance director
HOT = {"new_fd", "fx_charge", "new_owner_pe", "pe_debt", "hiring_fd", "funding_round", "bank_switch"}
FUNDING_PAIR_DAYS = 60      # new shares and new articles / share classes this close together: a funding round
SWITCH_DAYS = 180           # an all-assets charge paid off and a new one to another bank this close: a bank switch
SWITCH_CHECKS_MAX = 60      # charges registers read a run (one REST call each) to confirm a switch
HOME = {"united kingdom", "uk", "england", "scotland", "wales", "northern ireland", "great britain", "gb", "britain",
        "jersey", "guernsey", "isle of man", ""}

# Charges that prove FX: the holder is an FX provider, or the charge is for trade finance / foreign exchange.
FX_PROVIDERS = re.compile(r"\b(?:EBURY|CORPAY|CONVERA|CAMBRIDGE\s+(?:GLOBAL|MERCANTILE)|MONEYCORP|WESTERN\s+UNION|"
                          r"CURRENCIES\s+DIRECT|AFEX|ARGENTEX|ALPHA\s+(?:FX|GROUP\s+INTERNATIONAL)|GLOBAL\s+REACH|"
                          r"SMART\s+CURRENCY|CENTTRIP|IBANFIRST|KANTOX|CURRENCYCLOUD|BANKING\s+CIRCLE|"
                          r"FOREIGN\s+CURRENCY\s+EXCHANGE)\b", re.I)
FX_PURPOSE = re.compile(r"trade\s+finance|letters?\s+of\s+credit|documentary\s+credit|foreign\s+exchange|"
                        r"forward\s+(?:foreign\s+)?(?:exchange\s+)?contracts?|currency\s+(?:contracts?|hedg)|"
                        r"derivative|hedging|treasury\s+(?:dealing|products|transactions)", re.I)
FINANCE_DIRECTOR = re.compile(r"\b(?:chief financial officer|CFO|FD|financ(?:e|ial) director|director of finance)\b", re.I)
_NUMBER = re.compile(r"/company/([A-Z0-9]{8})/")


def _day(value: str) -> Optional[date]:
    try:
        return date.fromisoformat((value or "")[:10])
    except ValueError:
        return None


def _within(value: str, today: date, days: int) -> bool:
    d = _day(value)
    return bool(d and today - timedelta(days=days) <= d <= today + timedelta(days=1))


def _person(name: str) -> str:
    """ "SMITH, John Andrew" -> "John Andrew Smith" (Companies House lists surname first)."""
    if "," in name:
        last, first = name.split(",", 1)
        return f"{first.strip().title()} {last.strip().title()}".strip()
    return name.strip().title()


def company_url(number: str) -> str:
    return f"https://find-and-update.company-information.service.gov.uk/company/{number}"


def classify(event: dict, tracked: dict[str, str], today: date) -> Optional[dict]:
    """One stream event as an alert, or None. tracked: {company number: name} of the Accounts + FX filings lists."""
    uri = event.get("resource_uri") or ""
    m = _NUMBER.search(uri + "/")
    if not m:
        return None
    number = m.group(1)
    if (event.get("event") or {}).get("type") == "deleted":
        return None
    kind = event.get("resource_kind") or ""
    # The record path also identifies the feed when its resource kind is a subtype.
    resource = uri.split(f"/company/{number}/", 1)[-1].split("/")[0]
    kind = {"charges": "company-charges", "appointments": "company-officers", "officers": "company-officers",
            "persons-with-significant-control": "company-psc", "filing-history": "filing-history"}.get(resource, kind)
    data = event.get("data") or {}
    at = (event.get("event") or {}).get("published_at") or ""
    base = {"id": f"{kind}:{event.get('resource_id') or uri}", "at": at, "company_number": number,
            "company_name": tracked.get(number, ""), "tracked": number in tracked, "url": company_url(number)}

    if kind.startswith("company-charges"):
        holders = ", ".join(p.get("name", "") for p in data.get("persons_entitled") or [] if p.get("name"))
        words = " ".join([holders, (data.get("classification") or {}).get("description", ""),
                          (data.get("particulars") or {}).get("description", "")])
        provider = FX_PROVIDERS.search(holders)
        purpose = FX_PURPOSE.search(words)
        new = _within(data.get("delivered_on") or data.get("created_on") or "", today, RECENT_DAYS) \
            and data.get("status", "outstanding") == "outstanding"
        if new:
            base["at"] = data.get("delivered_on") or data["created_on"]
        charge_url = company_url(number) + "/charges"
        if re.fullmatch(r"/company/[A-Z0-9]{8}/charges/[a-zA-Z0-9_-]+", uri):
            charge_url = company_url(number) + uri[uri.index("/charges/"):]
        if (provider or purpose) and new:
            why = f"charge in favour of {holders}" if provider else f"charge for {purpose.group(0).lower()} ({holders})"
            return {**base, "kind": "fx_charge", "title": "Charge to an FX provider" if provider else "Trade finance / FX charge",
                    "detail": why, "url": charge_url, "hot": True}
        lender = pe.lender_kind(holders)
        if lender and new:
            return {**base, "kind": "pe_debt", "title": "Buyout-style debt: a new charge to " + lender.split(" (")[0][2:],
                    "detail": f"in favour of {holders}", "url": charge_url, "hot": True}
        if number not in tracked:
            return None
        if new and any(banks.classify(p.get("name") or "") for p in data.get("persons_entitled") or []):
            return {**base, "kind": "new_charge", "title": "New charge to a lender",
                    "detail": f"in favour of {holders}" if holders else "", "url": charge_url,
                    "hot": False}
        if data.get("status") == "fully-satisfied" and _within(data.get("satisfied_on") or "", today, RECENT_DAYS):
            return {**base, "id": base["id"] + ":paid", "kind": "charge_paid", "title": "Charge paid off", "detail": f"was held by {holders}" if holders else "",
                    "url": charge_url, "hot": False}
        return None

    if number not in tracked and not kind.startswith("company-officers"):
        return None

    if kind.startswith("filing-history"):
        if data.get("transaction_id"):
            base["id"] = f"filing-history:{data['transaction_id']}"
        return filing_alert(base, data, today)

    if kind.startswith("company-insolvency"):
        cases = data.get("cases") or []
        what = ", ".join(sorted({(c.get("type") or "").replace("-", " ") for c in cases if c.get("type")})) or "insolvency case"
        return {**base, "id": f"insolvency:{number}:{len(cases)}", "kind": "insolvency", "title": "Insolvency case opened",
                "detail": what, "url": company_url(number) + "/insolvency", "hot": False}

    if kind.startswith("company-officers"):
        role = (data.get("officer_role") or "").lower()
        if role not in ("director", "corporate-director", "secretary"):
            return None
        who = _person(data.get("name") or "")
        if number not in tracked:   # a company not on the lists: only a new finance director (FD_FINDS_MAX)
            occupation = data.get("occupation") or ""
            if role != "director" or data.get("resigned_on") or not _within(data.get("appointed_on") or "", today, RECENT_DAYS) \
                    or not FINANCE_DIRECTOR.search(occupation) or jobs.NOT_FD.search(occupation):
                return None
        if data.get("resigned_on") and _within(data["resigned_on"], today, RECENT_DAYS):
            return {**base, "id": base["id"] + ":left", "kind": "director_left", "title": "Director resigned" if role != "secretary" else "Company secretary left",
                    "detail": who, "person": who, "url": company_url(number) + "/officers", "hot": False}
        if not data.get("resigned_on") and _within(data.get("appointed_on") or "", today, RECENT_DAYS):
            occupation = data.get("occupation") or ""
            base["at"] = data["appointed_on"]
            fd = role == "director" and bool(FINANCE_DIRECTOR.search(occupation)) and not jobs.NOT_FD.search(occupation)
            country = (data.get("country_of_residence") or "").strip()
            abroad = not fd and role != "secretary" and country.lower().replace(".", "").strip() not in HOME
            title = "New finance director" if fd else ("New company secretary" if role == "secretary" else
                                                       f"New director based in {country.title()}" if abroad else "New director")
            return {**base, "kind": "new_fd" if fd else "director_abroad" if abroad else "new_director", "title": title,
                    "detail": f"{who}{f' ({occupation})' if occupation else ''}", "person": who if role == "director" else "",
                    # where the new FD lives (29 Dec 2026): a UK-based FD points to finance run from the UK
                    # (on every director's appointment: the news can confirm a new director as the FD later — confirm_fd)
                    **({"based": country.title()} if country and role != "secretary" else {}),
                    "url": company_url(number) + "/officers", "hot": fd}
        return None

    if kind.startswith("company-psc"):
        psc = data.get("kind") or ""
        if data.get("ceased_on") or data.get("ceased") or "statement" in psc:
            return None
        if not _within(data.get("notified_on") or "", today, OWNER_RECENT_DAYS):
            return None
        base["at"] = data["notified_on"]
        if psc.startswith("individual-"):
            return {**base, "kind": "new_owner_individual", "title": "New individual with significant control",
                    "detail": "", "url": company_url(number) + "/persons-with-significant-control", "hot": False}
        if "corporate" not in psc and "legal-person" not in psc:
            return None
        owner = data.get("name") or ""
        country = ((data.get("identification") or {}).get("country_registered") or "").strip()
        backed = bool(triggers.investor_owner([{"kind": "corporate", "name": owner}]))
        return {**base, "kind": "new_owner_pe" if backed else "new_owner",
                "title": "New owner — looks private-equity backed" if backed else "New corporate owner",
                "detail": owner + (f" ({country})" if country else ""), "url": company_url(number) + "/persons-with-significant-control",
                "hot": backed}
    return None


# --- Filings: money coming in, a deal being prepared, trouble -------------------------------------------------------

_ARTICLES_TYPES = {"MA", "SH08", "SH10", "SH02", "CC04"}       # articles; share classes renamed / rights varied / split
_ARTICLES_WORDS = re.compile(r"articles|class(?:es)? of shares|share class|variation of (?:class )?rights|"
                             r"redesignat|sub-?divi|preference shares|RES01|RES12", re.I)
_INSOLVENCY = re.compile(r"^(?:LIQ|LRESEX|LRESSP|AM0|AM1|AM2|WU|COM[0-9]|4\.|2\.|600|F10)", re.I)


def _capital(values: dict) -> str:
    """ "GBP 1,234.56" from a return of allotment's statement of capital."""
    parts = [f"{c.get('currency', '')} {c.get('figure', '')}".strip() for c in (values or {}).get("capital") or []
             if c.get("figure")]
    return " + ".join(parts)


def filing_alert(base: dict, data: dict, today: date) -> Optional[dict]:
    """A tracked company's filing as an alert: new shares, new articles / share classes, a new auditor, a moved
    year-end, insolvency. Only filings dated within RECENT_DAYS."""
    if not _within(data.get("date") or "", today, RECENT_DAYS):
        return None
    ftype = (data.get("type") or "").upper()
    category = (data.get("category") or "").lower()
    words = " ".join([data.get("description") or "", ftype] +
                     [f"{r.get('type', '')} {r.get('description', '')}" for r in data.get("resolutions") or []])
    number = base["company_number"]
    filed = f"filed {data.get('date', '')[:10]}"
    if category in ("insolvency", "liquidation", "administration") or _INSOLVENCY.match(ftype):
        return {**base, "kind": "insolvency", "title": "Insolvency filing", "detail": f"{ftype} {filed}",
                "url": company_url(number) + "/filing-history", "hot": False}
    if ftype in ("AA", "AAMD") or (category == "accounts" and
                                  (data.get("description") or "").startswith("accounts-with-accounts-type")):
        return {**base, "at": data["date"], "kind": "accounts_filed", "title": "Accounts filed",
                "detail": filed, "url": company_url(number) + "/filing-history?category=accounts", "hot": False}
    if ftype == "SH01":
        cap = _capital(data.get("description_values") or {})
        return {**base, "kind": "shares_allotted", "title": "New shares issued (money coming in)",
                "detail": f"return of allotment {filed}" + (f"; capital now {cap}" if cap else ""),
                "url": company_url(number) + "/filing-history", "hot": False}
    if ftype in _ARTICLES_TYPES or (category in ("resolution", "incorporation", "capital") and _ARTICLES_WORDS.search(words)):
        return {**base, "kind": "articles_changed", "title": "New articles / share classes (often a funding round or deal)",
                "detail": f"{ftype or category} {filed}", "url": company_url(number) + "/filing-history", "hot": False}
    if ftype == "AA01":
        new_end = ((data.get("description_values") or {}).get("new_date") or "")[:10]
        return {**base, "kind": "year_end_changed", "title": "Accounting year-end changed (often after a takeover)",
                "detail": filed + (f"; new year-end {new_end}" if new_end else ""),
                "url": company_url(number) + "/filing-history", "hot": False}
    if category == "auditors" or ftype.startswith("AUD"):
        return {**base, "kind": "auditor_changed", "title": "Auditor resigned or changed",
                "detail": f"{ftype} {filed}", "url": company_url(number) + "/filing-history", "hot": False}
    return None


def funding_rounds(alerts: list[dict]) -> list[dict]:
    """New shares and new articles / share classes at the same company within FUNDING_PAIR_DAYS: a funding round."""
    by: dict[str, dict[str, list[dict]]] = {}
    for a in alerts:
        if a["kind"] in ("shares_allotted", "articles_changed"):
            by.setdefault(a["company_number"], {}).setdefault(a["kind"], []).append(a)
    out = []
    for number, kinds in by.items():
        pairs = [(s, r) for s in kinds.get("shares_allotted", []) for r in kinds.get("articles_changed", [])
                 if _day(s.get("at") or "") and _day(r.get("at") or "")
                 and abs((_day(s["at"]) - _day(r["at"])).days) <= FUNDING_PAIR_DAYS]
        if not pairs:
            continue
        s, r = max(pairs, key=lambda p: max(p[0]["at"], p[1]["at"]))
        at = max(s["at"], r["at"])
        out.append({**{k: s.get(k, "") for k in ("company_number", "company_name", "tracked")},
                    "id": f"funding_round:{number}:{at[:7]}", "at": at, "kind": "funding_round",
                    "title": "Funding round likely: new shares + new articles", "detail": f"{s.get('detail', '')}; {r.get('detail', '')}",
                    "url": company_url(number) + "/filing-history", "hot": True})
    return out


def bank_switch(charges: list[dict], today: date, days: int = SWITCH_DAYS) -> Optional[tuple[str, str, str]]:
    """(old bank, new bank, date) when an all-assets / debenture charge held by one bank was satisfied and one to a
    different bank created within `days` of today; None otherwise. charges: companies_house.get_charges rows."""
    def group(c: dict) -> str:
        g = banks.classify(c.get("name") or "")
        return g[0] if g else ""
    def all_assets(c: dict) -> bool:
        return c.get("floating_all") or bool(re.search(r"debenture|all assets", f"{c.get('classification')} {c.get('particulars')}", re.I))
    since = (today - timedelta(days=days)).isoformat()
    new = [c for c in charges if all_assets(c) and group(c) and (c.get("created_on") or "") >= since
           and c.get("status") in ("outstanding", "part-satisfied")]
    paid = [c for c in charges if all_assets(c) and group(c) and (c.get("satisfied_on") or "") >= since
            and c.get("status") == "fully-satisfied"]
    for n in sorted(new, key=lambda c: c.get("created_on") or "", reverse=True):
        for p in paid:
            if group(p) != group(n):
                return group(p), group(n), max(n.get("created_on") or "", p.get("satisfied_on") or "")
    return None


def confirm_fd(alert: dict, fetcher=None, today: Optional[date] = None) -> dict:
    """A new director the news names as the company's finance director / CFO (recently) becomes a new_fd alert."""
    if alert["kind"] not in ("new_director", "director_abroad") or not alert.get("company_name") or not alert.get("person"):
        return alert
    names = alert["person"].casefold().split()
    for p in news.appointments(alert["company_name"], fetcher=fetcher, today=today):
        match = p["name"].casefold().split()
        if (len(names) >= 2 and match and (names[0], names[-1]) == (match[0], match[-1])
                and FINANCE_DIRECTOR.search(p["title"]) and not jobs.NOT_FD.search(p["title"])
                and news.is_recent(p["date"], today, FD_NEWS_DAYS)):
            return {**alert, "kind": "new_fd", "title": f"New {p['title'].lower()}", "hot": True,
                    "detail": f"{alert['person']} — {p['title']} ({p['note']})"}
    return alert


# --- Reading the streams -------------------------------------------------------------------------------------------

def retry_delay(headers) -> float:
    """Streaming API requires at least one minute after 429, even on a different feed."""
    value = (headers or {}).get("Retry-After", "")
    if value.isdecimal():
        return max(60, int(value))
    try:
        return max(60, parsedate_to_datetime(value).timestamp() - time.time())
    except (TypeError, ValueError, OverflowError):
        return 60


def read_stream(path: str, key: str, timepoint: Optional[int], seconds: float,
                opener=urllib.request.urlopen, *, sleep=time.sleep, clock=time.monotonic,
                throttle=None, consume=None) -> tuple[list[dict], Optional[int], str]:
    """Resume after the last complete event. One budget covers all connection attempts.

    The live reader classifies each record immediately, keeping only matched alerts.
    Without a consumer return the raw records for offline replay.
    """
    deadline = clock() + seconds
    auth = base64.b64encode(f"{key}:".encode()).decode()
    events, last, why = [], timepoint, "time up"
    gap = False
    for attempt in range(3):
        remaining = deadline - clock()
        if remaining <= 0:
            break
        url = STREAM_BASE + path + (f"?timepoint={last}" if last is not None else "")
        request = urllib.request.Request(url, headers={"Authorization": f"Basic {auth}", "Accept": "application/json"})
        delay = 5 * (attempt + 1)
        try:
            with opener(request, timeout=min(60, remaining)) as response:
                for raw in response:
                    if clock() >= deadline:
                        return events, last, "HTTP 416 gap" if gap else "time up"
                    if not raw.strip():  # heartbeat, never advance the cursor
                        continue
                    try:
                        ev = json.loads(raw)
                        meta = ev["event"]
                        point = meta["timepoint"]
                        if type(point) is not int or point < 0 or not isinstance(ev.get("resource_uri"), str) or not ev["resource_uri"]:
                            raise ValueError
                    except (KeyError, TypeError, ValueError):
                        why = "invalid record"
                        break  # resume before a damaged line, never skip over it
                    if last is not None and point <= last:
                        continue
                    if consume is None:
                        events.append(ev)
                    else:
                        consume(ev)
                    last = point
                    try:
                        published = datetime.fromisoformat(meta["published_at"].replace("Z", "+00:00"))
                        if published.tzinfo is None:
                            published = published.replace(tzinfo=timezone.utc)
                        if abs(datetime.now(timezone.utc) - published) < timedelta(minutes=2):
                            return events, last, "HTTP 416 gap" if gap else "caught up"
                    except (KeyError, AttributeError, ValueError):
                        pass
                else:
                    why = "disconnected"
        except urllib.error.HTTPError as err:
            why = f"HTTP {err.code}"
            err.close()
            if err.code == 416 and last is not None and not gap:
                last, gap = None, True
                continue
            if err.code == 429:
                delay = retry_delay(err.headers)
                if throttle is not None:
                    throttle["retry_at"] = time.time() + delay
            elif err.code in (408, 500, 502, 503, 504):
                delay = max(10, delay)
            else:
                break
        except (OSError, http.client.HTTPException):
            why = "connection error"
        if attempt == 2 or clock() + delay >= deadline:
            break
        sleep(delay)
    return events, last, why


def scan_streams(key, state, tracked, today, seconds, reader=read_stream):
    """Use one connection at a time. A common refusal or cooldown applies to the whole key."""
    found, report = [], {}
    blocked = "" if key else "missing CH_STREAM_KEY"
    for name, path in STREAMS.items():
        count = 0

        def consume(ev):
            nonlocal count
            alert = classify(ev, tracked, today)
            if alert:
                found.append(alert)
            count += 1

        if blocked or state.get("retry_at", 0) > time.time():
            why = blocked or "HTTP 429 cooldown"
        else:
            _, state[name], why = reader(path, key, state.get(name), seconds, throttle=state, consume=consume)
            if why in ("HTTP 401", "HTTP 403"):
                blocked = "skipped after " + why
        # the reason too (29 Dec 2026): a month of "0 events" hid a refused key; a code like "HTTP 401" is safe in a public log
        print(f"{name}: {count} events" + (f" ({why})" if why else ""))
        report[name] = {"events": count, "reason": why}
    return found, report


def company_name(number: str, api_key: str) -> str:
    try:
        profile = companies_house.get_company_profile(number, api_key) or {}
    except Exception:  # noqa: BLE001 — a name is a nicety
        return ""
    return profile.get("company_name", "")


# --- News and job adverts: the same alerts, and new leads, from public headlines and job boards ------------------

from xml.etree import ElementTree as ET  # noqa: E402

from sourcer import matching  # noqa: E402

NEWS_DAYS = 10
NEWS_QUERIES = {   # Google News RSS, UK edition — each headline matched to the lists, or to Companies House by name
    "news_fd": ['appoints "finance director"', 'appoints CFO', '"chief financial officer" appointed', '"new finance director"',
                '"joins as finance director"', '"promoted to finance director"'],
    "news_abroad": ['acquires GmbH', 'acquires "B.V."', 'acquires Inc UK company', '"opens office in" UK firm',
                    '"export contract" UK', '"expands into" Europe UK firm', '"distribution agreement" UK manufacturer',
                    '"new factory" abroad UK company', '"King\'s Award for International Trade"',
                    '"UK Export Finance" backs', '"UK Export Finance" supports', 'UKEF guarantee exporter'],
    # New money (Zac, 12 Nov 2026: "companies which have just been funded which will have FX, or just got bought by a PE")
    "news_refinance": ['"completes refinancing" UK', '"refinances" "facility" UK'],
    "news_funding": ['raises "Series A" UK', 'raises "Series B" UK', 'raises "Series C" UK', '"growth investment" UK company',
                     '"secures £" investment international expansion', '"funding round" UK US expansion'],
    "news_pe": ['"management buyout" UK', '"private equity" backs UK company', '"acquired by" private equity UK',
                '"secondary buyout" UK', '"backed by" private equity acquires', '"investment from" private equity UK firm'],
}
_SUBJECT = re.compile(r"^(?:UK\s+|British\s+)?(.+?)\s+(?:has\s+)?(?:appoints|appointed|names|hires|welcomes|acquires|"
                      r"buys|opens|expands|wins|secures|signs|lands|launches|raises|closes|bags|completes)\b", re.I)
_NOT_A_COMPANY = re.compile(r"^(?:the|a|an|how|why|what|who|uk|britain|government|council|nhs|police|university)\b|"
                            r"\b(?:ceo|chief|boss|founder|director|minister|chancellor)\b", re.I)
# Job adverts (sourcer/jobs.py — the queries, the reading of each advert, the employer matching): kept here as names
# the rest of this tool and its tests use.
RECRUITERS = jobs.RECRUITERS
FD_JOB_TITLE = jobs.FD_TITLE
FD_JOB_QUERIES = [q for q, k, _ in jobs.QUERIES if k == "fd"]
FX_JOB_QUERIES = [q for q, k, _ in jobs.QUERIES if k in ("currency", "abroad")]
FX_WORDING = jobs.FX_WORDING
JOB_LOOKUPS_MAX = 250       # new Companies House name searches a run for advert employers not on the lists (cached)
STATS: dict[str, int] = {}   # counts for the log (public repo: no names)
LOOKUPS_MAX = 40            # Companies House name searches a run, for subjects not on the lists
# 14 Nov 2026 (discovery review: news and job adverts were the noisiest source — low volume, name-matching): headlines
# and adverts are triggers on companies already on the lists. Only a private-equity deal or a funding round about a
# company not on them is looked up and becomes a lead (the New money tab); a new FD, expansion abroad or a job advert
# at an unknown company isn't.
DISCOVER_FROM_NEWS = ("news_pe", "news_funding", "news_fd")   # a new FD at a company not on the lists: from 15 Nov 2026


def tracked_index(tracked: dict[str, str]) -> list[tuple[re.Pattern, str]]:
    """[(pattern for the name as a headline writes it, company number)] for names distinctive enough to match."""
    out = []
    for number, name in tracked.items():
        core = matching.normalise_name(name or "")
        if len(core) < 6 or len(core.split()) == 1 and len(core) < 8:
            continue   # "ACME" alone matches too much
        out.append((re.compile(r"(?<![A-Z0-9])" + re.escape(core) + r"(?![A-Z0-9])"), number))
    return out


def match_tracked(text: str, index: list[tuple[re.Pattern, str]]) -> str:
    up = matching.normalise_name(text) or text.upper()
    return next((number for pattern, number in index if pattern.search(up)), "")


_UKEF_OBJECT = re.compile(r"\b(?:UK Export Finance|UKEF)\s+(?:backs|supports|helps|guarantees|boosts|deal for)\s+"
                          r"(?:UK\s+|British\s+|\w+-based\s+|exporter\s+|manufacturer\s+)*(.+?)(?:\s+(?:to|with|in|as|for|on|after)\b|$)", re.I)


_DESCRIPTOR = re.compile(r"^(?:[A-Z][\w&-]*\s+){0,2}?(?:family-owned\s+|family\s+|independent\s+)?(?:firm|manufacturer|"
                         r"exporter|company|business|maker|supplier|distributor|importer|wholesaler|retailer|brand|"
                         r"start-?up|specialist|group|producer|grower)\b\s*", re.I)


def _clean_subject(name: str) -> str:
    name = _DESCRIPTOR.sub("", name.strip(" '\"‘’“”")).strip(" '\"‘’“”")
    return "" if not name or _NOT_A_COMPANY.search(name) or len(name) > 60 or not name[0].isupper() else name


_BOUGHT_SUBJECT = re.compile(r"^(?:UK\s+|British\s+)?(.+?)\s+(?:is\s+|has\s+been\s+)?(?:acquired|bought|backed|sold)\s+(?:by|to)\b", re.I)
_BACKS_OBJECT = re.compile(r"\b(?:backs|invests in|invests £[\d.]+\s?m in|acquires|completes (?:an? )?(?:investment in|buyout of|MBO of|"
                           r"management buyout of))\s+(?:UK\s+|British\s+|\w+-based\s+)?(.+?)(?:\s+(?:in|with|as|for|to|on)\b|$|,)", re.I)
_BUYOUT_OF = re.compile(r"\b(?:management buy-?out|MBO|buy-?out)\s+(?:of|at)\s+(.+?)(?:\s+(?:in|with|as|for|to|on|backed)\b|$|,)", re.I)


def headline_subject(headline: str) -> str:
    """The company a headline is about: who appoints / acquires / wins / raises, who was bought or backed, or whom
    UK Export Finance or a PE house backs."""
    text = headline.split(" - ")[0].strip()
    ukef = _UKEF_OBJECT.search(text)
    if ukef:
        return _clean_subject(ukef.group(1))
    m = _BOUGHT_SUBJECT.match(text)
    if m:
        inner = re.sub(r"^(?:the\s+)?(?:management\s+buy-?out|MBO|buy-?out)\s+(?:of|at)\s+", "", m.group(1), flags=re.I)
        return _clean_subject(inner)
    if _PE_HEADLINE.search(text):
        for rx in (_BUYOUT_OF, _BACKS_OBJECT):
            m = rx.search(text)
            if m:
                return _clean_subject(m.group(1))
    m = _SUBJECT.match(text)
    return _clean_subject(m.group(1)) if m else ""


_FD_HEADLINE = re.compile(r"\b(?:appoint|names?|named|hires?|welcomes?|joins?|promot)\w*\b.*\b(?:financ\w* director|"
                          r"CFO|chief financial officer|finance chief|head of finance|director of finance)\b|\b(?:new|incoming) "
                          r"(?:finance director|CFO|chief financial officer)\b", re.I)
_ABROAD_HEADLINE = re.compile(r"\b(?:acquir\w*|buys?|bought|opens?|expands?|expansion|export\w*|overseas|international|"
                              r"distribution (?:deal|agreement)|contract)\b.*\b(?:GmbH|B\.?V\.?|S\.?A\.?S?|S\.?p\.?A|Inc|"
                              r"LLC|Pty|abroad|overseas|export|Europe\w*|US|USA|America\w*|Asia\w*|China|India|Japan|"
                              r"Australia\w*|Canada|Dutch|German\w*|French|France|Spain|Spanish|Italy|Italian|Ireland|Irish|"
                              r"Middle East|Africa\w*|Nordic|Poland|Polish|Dubai|UAE|Saudi|Singapore|Hong Kong|Mexico|"
                              r"Brazil|Vietnam|Turkey|Netherlands|Belgium|Sweden|Norway|Denmark|Switzerland)\b|"
                              r"\bexport\w* (?:contract|deal|order|award|growth|sales)\b|"
                              r"\bKing'?s Award for (?:International Trade|Enterprise)", re.I)


_PE_HEADLINE = re.compile(r"\bmanagement buy-?out\b|\bMBO\b|\bsecondary buy-?out\b|\bprivate equity\b|\bPE[- ]backed\b|"
                          r"\b(?:backed|acquired|bought)\s+by\s+[A-Z][\w&]*(?:\s+[A-Z][\w&]*){0,3}\s+(?:Capital|Partners|Equity|LDC|BGF)\b|"
                          r"\b(?:LDC|BGF|Inflexion|Bridgepoint|Livingbridge|Palatine|Mobeus|Foresight|YFM|NorthEdge|Kester|"
                          r"Growth Capital Partners|Elysian|Tenzing|Synova|ECI)\b\s+(?:backs|invests|acquires|completes)", re.I)
_FUNDING_HEADLINE = re.compile(r"\b(?:raises?|raised|secures?|secured|lands?|closes?|bags?|completes?)\b[^.]*?(?:£|\$|€)\s?\d[\d.,]*\s?"
                               r"(?:m|mn|million|bn|billion)\b|\bSeries [A-E]\b|\bgrowth (?:investment|funding|capital)\b", re.I)


def headline_kind(headline: str) -> str:
    """news_fd (a finance director / CFO appointed), news_pe (bought by / backed by private equity, a buyout),
    news_funding (a funding round), news_abroad (buying, opening or selling abroad), or ""."""
    if (_FD_HEADLINE.search(headline) and FINANCE_DIRECTOR.search(headline)
            and not jobs.NOT_FD.search(headline)
            and not re.search(r"\b(?:seeks?|seeking|search|vacancy|looking for|steps down|resigns?|leaves?|plans? to appoint)\b", headline, re.I)):
        return "news_fd"
    if re.search(r"\b(?:refinances|has refinanced|(?:completes|secures|agrees) (?:a |its )?(?:[£€$][\d.,]+[mb]? )?refinancing)\b", headline, re.I):
        return "news_refinance"
    if _PE_HEADLINE.search(headline) and re.search(
            r"\b(?:acquir\w+|bought|buys|buy-?out|MBO|backs|backed by|invests|investment|takeover|deal)\b", headline, re.I):
        return "news_pe"
    if _FUNDING_HEADLINE.search(headline) and re.search(
            r"\b(?:rais(?:es|ed)|funding|series [A-E]|investment|financ\w+|capital)\b", headline, re.I):
        return "news_funding"
    if re.search(r"\b(?:UK Export Finance|UKEF)\b", headline, re.I):
        return "news_abroad"
    return "news_abroad" if _ABROAD_HEADLINE.search(headline) else ""


def find_company(name: str, api_key: str) -> Optional[dict]:
    """An active company whose registered name is the name (Companies House name search), else the only active one with the
    same core name ("ACME GROUP LIMITED" for "Acme"; sourcer/jobs.py pick_company), or None."""
    data = companies_house._get(f"{companies_house.CH_BASE}/search/companies", {"q": name, "items_per_page": 20}, api_key) or {}
    return jobs.pick_company(name, data.get("items") or [])


def news_items(query: str, fetcher=None, today: Optional[date] = None) -> list[dict]:
    today = today or date.today()
    url = news.FEED.format(query=urllib.parse.urlencode({"q": f"{query} when:{NEWS_DAYS}d", "hl": "en-GB", "gl": "GB", "ceid": "GB:en"}))
    xml = (fetcher or news.fetch)(url)
    if not xml:
        return []
    try:
        root = ET.fromstring(xml)
    except ET.ParseError:
        return []
    out = []
    for item in root.iter("item"):
        try:
            when = parsedate_to_datetime(item.findtext("pubDate") or "").date()
        except (TypeError, ValueError):
            continue
        if not 0 <= (today - when).days <= NEWS_DAYS:
            continue
        out.append({"headline": re.sub(r"\s+", " ", item.findtext("title") or "").strip(), "link": item.findtext("link") or "",
                    "date": when.isoformat(), "source": re.sub(r"<[^>]+>", "", item.findtext("source") or "").strip()})
    return out


def news_signals(tracked: dict[str, str], api_key: str, fetcher=None, today: Optional[date] = None,
                 lookup=None) -> tuple[list[dict], list[dict]]:
    """(alerts, discovery rows) from the day's headlines: a company on the lists named in a finance-director,
    expansion-abroad, private-equity or funding headline is an alert (hot); a company not on the lists, found on
    Companies House by its exact name, is a new lead only for a private-equity deal or a funding round
    (DISCOVER_FROM_NEWS)."""
    index = tracked_index(tracked)
    lookup = lookup or (lambda name: find_company(name, api_key) if api_key else None)
    alerts, found, lookups, seen = [], [], 0, set()
    for queries in NEWS_QUERIES.values():
        for q in queries:
            for item in news_items(q, fetcher, today):
                h = item["headline"]
                if h in seen:
                    continue
                seen.add(h)
                kind = headline_kind(h.split(" - ")[0])
                if not kind:
                    continue
                number = match_tracked(h.split(" - ")[0], index)
                company = {"company_number": number, "company_name": tracked.get(number, "")} if number else None
                if not company and kind in DISCOVER_FROM_NEWS and lookups < LOOKUPS_MAX:
                    subject = headline_subject(h)
                    if subject:
                        lookups += 1
                        company = lookup(subject)
                if not company or not company.get("company_number"):
                    continue
                title = {"news_refinance": "Refinancing reported", "news_fd": "In the news: new finance director", "news_pe": "In the news: private-equity deal",
                         "news_funding": "In the news: just raised funding"}.get(kind, "In the news: expanding abroad")
                alerts.append({"id": f"{kind}:{company['company_number']}:{item['date']}", "at": item["date"] + "T07:00:00",
                               "kind": kind, "company_number": company["company_number"], "company_name": company["company_name"],
                               "tracked": bool(number), "hot": True, "title": title,
                               "detail": f"{h} ({item['date']})", "url": item["link"] or company_url(company["company_number"])})
                if not number:
                    found.append({"company_number": company["company_number"], "company_name": company["company_name"],
                                  "discovered": item["date"], "discovered_by": f"news: {h}",
                                  "filed_fx_score": 55 if kind in ("news_abroad", "news_pe") else 50})
    STATS.update({"headlines": len(seen), "name lookups": lookups})
    return alerts, found


def job_adverts(fetch_json=None, sleep=None, stats: Optional[dict] = None) -> list[dict]:
    """Adverts from Adzuna (ADZUNA_APP_ID + ADZUNA_APP_KEY) and Reed (REED_API_KEY), last 14 days, agencies left out,
    the promising Reed ones read in full (sourcer/jobs.py). Empty without keys."""
    sleep = sleep or (time.sleep if fetch_json is None else (lambda s: None))
    fetch_json = fetch_json or _fetch_json
    adzuna = (os.environ.get("ADZUNA_APP_ID", "").strip(), os.environ.get("ADZUNA_APP_KEY", "").strip())
    reed = os.environ.get("REED_API_KEY", "").strip()
    stats = stats if stats is not None else {}
    adverts = jobs.fetch_adverts(fetch_json, adzuna=adzuna, reed=reed, sleep=sleep, stats=stats)
    order = {"currency": 0, "abroad": 1, "treasury": 2, "trade": 3, "fd": 4}
    adverts.sort(key=lambda a: order.get(a.get("query_kind"), 5))
    stats["_full_reads"] = jobs.read_full_reed(adverts, fetch_json, reed, sleep=sleep)
    return adverts


def _fetch_json(url: str, basic_user: Optional[str]):
    headers = {"User-Agent": news.USER_AGENT}
    if basic_user:
        headers["Authorization"] = "Basic " + base64.b64encode(f"{basic_user}:".encode()).decode()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=20) as r:
            return json.loads(r.read(5_000_000).decode("utf-8", "replace"))
    except (OSError, ValueError):
        return None


fx_wording = jobs.fx_wording


JOB_PROFILES_MAX = 300      # company profiles read a run (sector codes: agencies, consultancies … left out), cached


def job_signals(tracked: dict[str, str], api_key: str, adverts: list[dict], lookup=None, discover: bool = False,
                cache: Optional[dict] = None, employers_out: Optional[dict] = None,
                today: Optional[date] = None, profile=None) -> tuple[list[dict], list[dict]]:
    """(alerts, discovery rows) from the adverts, one employer at a time (sourcer/jobs.py `employers`, best first): one
    on the lists hiring is an alert, a finance director / CFO advert a hot one (hiring_fd). One not on the lists is looked
    up on Companies House when its adverts score jobs.LOOKUP_MIN+ (or name currency work, or advertise an FD) — the
    search cached in `cache` between runs, JOB_LOOKUPS_MAX new searches a run — and becomes a new lead when it names
    currency work, advertises an FD or scores jobs.LEAD_MIN+ (any match with `discover`). `employers_out` gets every
    employer with its status (on_list / new_lead / matched / not_found / waiting / not_looked_up / excluded) for the Job
    adverts tab. A matched employer's sector codes (its Companies House profile, `profile`, cached) leave out agencies,
    job boards, accountancy practices, consultancies and payments firms (sourcer/jobs.py `excluded`)."""
    today = today or date.today()
    index = tracked_index(tracked)
    lookup = lookup or (lambda name: find_company(name, api_key) if api_key else None)
    cache = cache if cache is not None else {}
    profile = profile or (lambda number: companies_house.get_company_profile(number, api_key) if api_key else None)
    by = jobs.employers(adverts)
    alerts, found, lookups, profiles = [], [], 0, 0
    for e in sorted(by.values(), key=lambda e: (-e["score"], e["employer"])):
        number = match_tracked(e["employer"], index)
        company = None
        if number:
            company = {"company_number": number, "company_name": tracked[number]}
            e.update(company_number=number, company_name=tracked[number], status="on_list", match="list")
        else:
            worth = discover or e["fd"] or bool(e["quote"]) or e["score"] >= jobs.LOOKUP_MIN
            if not worth:
                e["status"] = "not_looked_up"
                continue
            early = jobs.excluded(e)                      # an agency by its name or spread: no search spent on it
            if early:
                e.update(status="excluded", excluded=early)
                continue
            if not jobs.lookup_due(cache, e["key"], today):
                hit = cache[e["key"]]
                company = {"company_number": hit["company_number"], "company_name": hit.get("company_name", "")} \
                    if hit.get("company_number") else None
            elif lookups < JOB_LOOKUPS_MAX:
                lookups += 1
                company = lookup(e["employer"])
                cache[e["key"]] = {**({k: company[k] for k in ("company_number", "company_name") if company.get(k)} if company else {}),
                                   "at": today.isoformat()}
                if company and company.get("match"):
                    cache[e["key"]]["match"] = company["match"]
            else:
                e["status"] = "waiting"
                continue
            if not company or not company.get("company_number"):
                e["status"] = "not_found"
                continue
            entry = cache.setdefault(e["key"], {"company_number": company["company_number"], "at": today.isoformat()})
            if "accounts" not in entry and profiles < JOB_PROFILES_MAX:
                profiles += 1
                prof = profile(company["company_number"])
                if prof:                                  # a profile that didn't load is tried again next run
                    entry.update(sic=prof.get("sic_codes") or [], status=prof.get("company_status") or "", type=prof.get("type") or "",
                                 accounts=((prof.get("accounts") or {}).get("last_accounts") or {}).get("type") or "none")
                    STATS["advert profiles with sector codes"] = STATS.get("advert profiles with sector codes", 0) + bool(entry["sic"])
                else:
                    STATS["advert profiles not loaded"] = STATS.get("advert profiles not loaded", 0) + 1
            e["sic"] = entry.get("sic") or []
            why = jobs.excluded(e, company.get("company_name", ""), entry.get("sic"), entry.get("status", ""), entry.get("type", ""),
                                entry.get("accounts", ""))
            if why:
                e.update(company_number=company["company_number"], company_name=company.get("company_name", ""),
                         status="excluded", excluded=why)
                continue
            # a new lead: an FD advert, a strong advert, or currency wording beside a currency / treasury / trade role —
            # payroll-abroad wording alone is mostly payroll bureaux and staffing firms; small accounts: check by hand
            small = entry.get("accounts") in jobs.SMALL_ACCOUNTS
            lead = discover or e["fd"] or e["score"] >= jobs.LEAD_MIN or bool(e["quote"] and set(e["kinds"]) - {"abroad", "fd"})
            lead = lead and not small
            e.update(company_number=company["company_number"], company_name=company.get("company_name", ""),
                     match=company.get("match") or cache.get(e["key"], {}).get("match", "exact"),
                     status="new_lead" if lead else "matched", accounts=entry.get("accounts", ""),
                     **({"note": f"Files {entry['accounts']} accounts — check it's the advertiser"} if small else {}))
            if not lead:
                continue
        done = set()
        for a in sorted(e["adverts"], key=lambda ad: ad["date"] or "", reverse=True):
            advertised = _day(a["date"])
            if not advertised or advertised > today:
                continue
            kind = "hiring_fd" if a["fd"] else "hiring_treasury" if a.get("duties") else "hiring"
            # any other role counts only when it shows the company dealing abroad (30 Nov 2026: a builder or a driver
            # advert said nothing about FX) — jobs.overseas_signs
            signs = jobs.overseas_signs(a) if kind == "hiring" else []
            if kind == "hiring" and not signs:
                STATS["adverts with nothing abroad, no alert"] = STATS.get("adverts with nothing abroad, no alert", 0) + 1
                continue
            # A general export vacancy should not hide a separate treasury vacancy.
            role = "fx_role" if kind == "hiring" and jobs.TREASURY_TITLE.search(a["title"]) else kind
            if role in done:            # the same company's role advertised on several boards / pages
                continue
            done.add(role)
            detail = [f"advertised {a['date']}"] + ([f"names {', '.join(a['currencies'])}"] if a["currencies"] else [])
            alerts.append({"id": f"{kind}:{company['company_number']}:{matching.normalise_name(a['title'])[:40]}",
                           "at": a["date"] + "T07:00:00", "kind": kind,
                           "company_number": company["company_number"], "company_name": e.get("company_name", ""),
                           "tracked": bool(number), "hot": a["fd"],
                           "title": f"Hiring a finance director: {a['title'][:60]}" if a["fd"]
                           else f"Hiring with treasury duties ({', '.join(a['duties'][:2])}): {a['title'][:60]}" if a.get("duties")
                           else f"Hiring for work abroad ({'; '.join(signs[:2])}): {a['title'][:60]}",
                           "detail": ", ".join(detail) + (f" — “{a['quote']}”" if a["quote"] else ""),
                           "url": a["link"] or company_url(company["company_number"])})
        if not number:
            best = e["adverts"][0]
            found.append({"company_number": company["company_number"], "company_name": e.get("company_name", ""),
                          "discovered": best["date"], "discovered_by": f"job advert: {best['title']}"
                          + (f" — “{e['quote']}”" if e["quote"] else ""), "source": "job_advert", "source_url": best["link"],
                          "filed_fx_score": (55 if e["quote"] else 50) + (5 if e["score"] >= 60 else 0),
                          "job_score": e["score"], **({"currencies_in_adverts": ", ".join(e["currencies"])} if e["currencies"] else {})})
    if employers_out is not None:
        employers_out.update(by)
    STATS.update({"job adverts": len(adverts), "adverts naming currency work": sum(1 for a in adverts if fx_wording(a)),
                  "advert name lookups": lookups, "new leads from adverts": len(found), "advert employers": len(by),
                  "advert profiles read": profiles})
    return alerts, found


# --- Telegram ------------------------------------------------------------------------------------------------------

def telegram(text: str) -> bool:
    token, chat = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip(), os.environ.get("TELEGRAM_CHAT_ID", "").strip()
    if not token or not chat:
        return False
    body = urllib.parse.urlencode({"chat_id": chat, "text": text[:4000], "disable_web_page_preview": "true"}).encode()
    try:
        with urllib.request.urlopen(f"https://api.telegram.org/bot{token}/sendMessage", body, timeout=20) as r:
            return r.status == 200
    except OSError:
        return False


def send_hot(alerts: list[dict], heading: str, limit: int = 20, send_telegram=None) -> str:
    """The new hot alerts to Telegram, one message each, when its secrets are set (dormant otherwise: Zac, 14 Nov 2026 —
    "just have the alert on the dash"; the Accounts page shows them). Returns what was sent, for the log."""
    if not alerts:
        return "nothing"
    send_telegram = send_telegram or telegram
    sent = sum(1 for a in alerts[:limit] if send_telegram(alert_line(a)))
    return f"Telegram {sent}" if sent else "nothing (the dashboard shows them)"


def alert_line(a: dict) -> str:
    who = a.get("company_name") or a["company_number"]
    return f"{a['title']}: {who}" + (f" — {a['detail']}" if a.get("detail") else "") + f"\n{a['url']}"


def digest(alerts: list[dict], now: datetime) -> str:
    since = (now - timedelta(hours=24)).isoformat()
    recent = [a for a in alerts if (a.get("at") or "") >= since[:19]]
    if not recent:
        return ""
    hot = [a for a in recent if a.get("hot")]
    rest = [a for a in recent if not a.get("hot")]
    lines = [f"FX alerts — last 24 hours: {len(hot)} hot, {len(rest)} other"]
    lines += ["", "HOT"] + [alert_line(a) for a in hot[:15]] if hot else []
    counts: dict[str, int] = {}
    for a in rest:
        counts[a["title"]] = counts.get(a["title"], 0) + 1
    if counts:
        lines += ["", "Also: " + ", ".join(f"{n} × {t.lower()}" for t, n in sorted(counts.items(), key=lambda x: -x[1]))]
    lines += ["", "All alerts: the Alerts tab on the Accounts page"]
    return "\n".join(lines)


# --- Main ----------------------------------------------------------------------------------------------------------

def _load(path: str, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def _save(path: str, data) -> None:
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f)


def keep_fd_finds(alerts: list[dict], tracked: dict) -> list[dict]:
    """The alerts with at most FD_FINDS_MAX new finance directors at companies still not on the lists (the newest), so
    they never crowd out the lists' own alerts under ALERTS_MAX."""
    outside = 0
    kept = []
    for a in alerts:   # newest first (merge_alerts)
        if a.get("kind") == "new_fd" and a.get("company_number") not in tracked:
            outside += 1
            if outside > FD_FINDS_MAX:
                continue
        kept.append(a)
    return kept


def merge_alerts(old: list[dict], new: Iterable[dict]) -> list[dict]:
    # Filing transactions and stream resources have different IDs. Keep the filing
    # date and document, irrespective of which feed delivered the event first.
    by_id = {}
    for a in (*old, *new):
        old_item = by_id.get(a["id"])
        newer_ad = (old_item and a.get("kind", "").startswith("hiring")
                    and a.get("at", "") > old_item.get("at", ""))
        if not old_item or newer_ad or a.get("stream_ids") or (a.get("hot") and not old_item.get("hot")):
            by_id[a["id"]] = {**by_id.get(a["id"], {}), **a}
    for filing in list(by_id.values()):
        for alias in filing.get("stream_ids", []):
            stream = by_id.pop(alias, None)
            # Preserve an appointment confirmed by news even if the register omitted the occupation.
            if stream and filing["kind"] == "new_director" and stream["kind"] in ("new_fd", "director_abroad"):
                filing.update({k: stream[k] for k in ("kind", "title", "detail", "hot", "person", "based") if k in stream})
    return sorted(by_id.values(), key=lambda a: a.get("at") or "", reverse=True)[:ALERTS_MAX]


# --- The Gazette: winding-up petitions (before Companies House shows any insolvency) --------------------------------

GAZETTE_FEED = ("https://www.thegazette.co.uk/all-notices/notice/data.feed?noticetype=2450&results-page-size=100"
                "&start-publish-date={since}")   # notice code 2450: petitions to wind up (companies); Open Government Licence
GAZETTE_DAYS = 14
_ATOM = "{http://www.w3.org/2005/Atom}"
_CO_NUMBER = re.compile(r"\b((?:SC|NI|OC|SO|NC)?\d{6,8})\b")


def gazette_petitions(tracked: dict[str, str], fetcher=None, today: Optional[date] = None) -> tuple[list[dict], int]:
    """(petition alerts for the lists' companies, notices read): matched by the company number in the notice, else by
    its name as the notice writes it."""
    today = today or date.today()
    xml = (fetcher or news.fetch)(GAZETTE_FEED.format(since=(today - timedelta(days=GAZETTE_DAYS)).isoformat()))
    if not xml:
        return [], 0
    try:
        root = ET.fromstring(xml)
    except ET.ParseError:
        return [], 0
    index = tracked_index(tracked)
    out, read = [], 0
    for entry in root.iter(_ATOM + "entry"):
        read += 1
        title = re.sub(r"\s+", " ", entry.findtext(_ATOM + "title") or "").strip()
        text = " ".join(t for t in entry.itertext() if t)
        number = next((n.zfill(8) for n in _CO_NUMBER.findall(text) if n.zfill(8) in tracked), "") or match_tracked(title, index)
        if not number:
            continue
        when = (entry.findtext(_ATOM + "published") or entry.findtext(_ATOM + "updated") or today.isoformat())[:10]
        link = next((l.get("href") for l in entry.iter(_ATOM + "link") if l.get("href")), "")
        out.append({"id": f"petition:{number}:{when}", "at": when + "T07:00:00", "kind": "petition", "company_number": number,
                    "company_name": tracked.get(number, ""), "tracked": True, "title": "Winding-up petition (Gazette)",
                    "detail": title[:160], "url": link or company_url(number), "hot": False})
    return out, read


def run_signals(args, store: dict, alerts: list[dict], now: datetime) -> None:
    tracked = _load(args.tracked, {}) or {}
    api_key = os.environ.get("COMPANIES_HOUSE_API_KEY", "").strip()
    news_alerts, news_found = news_signals(tracked, api_key, today=now.date())
    query_counts: dict = {}
    adverts = job_adverts(stats=query_counts)
    previous_jobs = _load(args.jobs, {}) or {}
    cache = previous_jobs.get("lookups") or {}
    by_employer: dict = {}
    job_alerts, job_found = job_signals(tracked, api_key, adverts, cache=cache, employers_out=by_employer, today=now.date())
    keep_from = (now.date() - timedelta(days=120)).isoformat()
    employers = jobs.merge(previous_jobs, by_employer, now.date())
    statuses: dict[str, int] = {}
    for e in employers.values():
        statuses[e.get("status", "")] = statuses.get(e.get("status", ""), 0) + 1
    _save(args.jobs, {"made_at": now.isoformat(), "days": jobs.DAYS,
                      "boards": [b for b, on in (("Adzuna", os.environ.get("ADZUNA_APP_ID")), ("Reed", os.environ.get("REED_API_KEY"))) if on],
                      "counts": {"adverts": len(adverts), "employers_this_run": len(by_employer), "employers": len(employers),
                                 "full_reads": query_counts.get("_full_reads", 0), "calls": query_counts.get("_calls", {}),
                                 "statuses": statuses},
                      "queries": jobs.query_stats(query_counts, by_employer),
                      "employers": list(employers.values()),
                      "lookups": {k: v for k, v in cache.items() if (v.get("at") or "") >= keep_from or v.get("company_number")}})
    discoveries = _load(args.discoveries, {}) or {}
    rows = {r["company_number"]: r for r in discoveries.get("rows") or []}
    for r in news_found + job_found:
        rows.setdefault(r["company_number"], r)
    old_ids = {a["id"] for a in alerts}
    petitions, notices = gazette_petitions(tracked, today=now.date())
    found = news_alerts + job_alerts + petitions
    fresh = [a for a in found if a["id"] not in old_ids]
    alerts = merge_alerts(alerts, found)
    sent = send_hot([a for a in fresh if a.get("hot") and a["tracked"]], "New hot alerts from the news",
                    limit=10) if args.telegram else "nothing (test run)"
    _save(args.alerts, {"made_at": now.isoformat(), "count": len(alerts), "items": alerts})
    _save(args.discoveries, {"made_at": now.isoformat(), "rows": sorted(rows.values(), key=lambda r: r.get("discovered", ""), reverse=True)[:500]})
    keys = "with job-board keys" if os.environ.get("ADZUNA_APP_ID") or os.environ.get("REED_API_KEY") else "no job-board keys"
    print(f"Signals: headlines read {STATS.get('headlines', 0)}, Companies House name lookups {STATS.get('name lookups', 0)}; "
          f"news alerts {len(news_alerts)} (new leads {len(news_found)}), job adverts read {len(adverts)} ({keys}), "
          f"hiring alerts {len(job_alerts)} (finance director / CFO adverts {sum(a['kind'] == 'hiring_fd' for a in job_alerts)}; "
          f"new leads {len(job_found)}; adverts naming currency work {STATS.get('adverts naming currency work', 0)}, "
          f"advert name lookups {STATS.get('advert name lookups', 0)}); Gazette winding-up notices read {notices}, on the "
          f"lists {len(petitions)}; new alerts {len(fresh)}; sent: {sent}")
    print(f"Job adverts: {len(by_employer)} employers this run ({', '.join(f'{k} {n}' for k, n in sorted(statuses.items()))} on the tab); "
          f"full adverts read {query_counts.get('_full_reads', 0)}; board calls {query_counts.get('_calls', {})}")
    print(f"Company profiles read: {STATS.get('advert profiles read', 0)}; "
          f"excluded employers: {statuses.get('excluded', 0)}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--tracked", default="tracked.json")
    parser.add_argument("--state", default="stream.json")
    parser.add_argument("--alerts", default="alerts.json")
    parser.add_argument("--discoveries", default="discoveries.json")
    parser.add_argument("--jobs", default="jobs.json", help="the Job adverts tab's employers (read and updated, --signals)")
    parser.add_argument("--seconds", type=float, default=240, help="per stream")
    parser.add_argument("--telegram", action="store_true",
                        help="send the new hot alerts to Telegram when its secrets are set")
    parser.add_argument("--digest", action="store_true", help="send the last 24 hours' summary to Telegram (if set) and stop")
    parser.add_argument("--signals", action="store_true",
                        help="news headlines (new FD, expansion abroad) and job adverts instead of the streams")
    args = parser.parse_args()

    store = _load(args.alerts, {}) or {}
    alerts = store.get("items") or []
    now = datetime.now(timezone.utc)
    if args.digest:
        text = digest(alerts, now)
        how = "nothing new" if not text else "sent to Telegram" if telegram(text) else "on the dashboard only"
        print(f"digest: {len([a for a in alerts if (a.get('at') or '') >= (now - timedelta(hours=24)).isoformat()[:19]])} "
              f"alerts in the last 24 hours; {how}")
        return

    if args.signals:
        run_signals(args, store, alerts, now)
        return
    key = os.environ.get("CH_STREAM_KEY", "").strip()
    tracked = _load(args.tracked, {}) or {}
    state = _load(args.state, {}) or {}
    today = now.date()
    found, report = scan_streams(key, state, tracked, today, args.seconds)
    _save("stream_report.json", report)
    news_checked = 0
    for i, a in enumerate(found):
        if a["kind"] in ("new_director", "director_abroad") and news_checked < NEWS_CHECKS_MAX:
            found[i] = confirm_fd(a, today=today)
            news_checked += 1
    api_key = os.environ.get("COMPANIES_HOUSE_API_KEY", "").strip()
    discoveries = _load(args.discoveries, {}) or {}
    rows = {r["company_number"]: r for r in discoveries.get("rows") or []}
    for a in found:
        if a["kind"] in ("fx_charge", "pe_debt") and not a["tracked"]:
            a["company_name"] = a["company_name"] or (company_name(a["company_number"], api_key) if api_key else "")
            fx = a["kind"] == "fx_charge"
            rows.setdefault(a["company_number"], {"company_number": a["company_number"], "company_name": a["company_name"],
                                                   "discovered": a["at"][:10], "discovered_by": a["detail"],
                                                   **({"fx_today": f"Uses an FX provider: {a['detail']}"} if fx else
                                                      {"pe_backed": a["detail"].removeprefix("in favour of ")}),
                                                   "filed_fx_score": 60 if fx else 55})
    # a new finance director anywhere in the UK (FD_FINDS_MAX): the finder sizes it and reads its accounts first
    fd_finds = 0
    for a in found:
        if a["kind"] == "new_fd" and not a["tracked"] and a["company_number"] not in rows:
            rows[a["company_number"]] = {"company_number": a["company_number"], "company_name": a["company_name"],
                                         "discovered": a["at"][:10], "source": "new_fd", "source_url": a["url"],
                                         "discovered_by": "New finance director appointed " + a["at"][:10],
                                         "filed_fx_score": 50}
            fd_finds += 1
    fd_rows = sorted((r for r in rows.values() if r.get("source") == "new_fd"), key=lambda r: r.get("discovered", ""), reverse=True)
    for r in fd_rows[FD_FINDS_MAX:]:
        rows.pop(r["company_number"], None)
    # A charge moving: read that company's charges register once to see whether it changed bank
    checked = set()
    for a in list(found):
        if a["kind"] in ("new_charge", "charge_paid") and a["tracked"] and api_key and len(checked) < SWITCH_CHECKS_MAX:
            if a["company_number"] in checked:
                continue
            checked.add(a["company_number"])
            try:
                moved = bank_switch(companies_house.get_charges(a["company_number"], api_key), today)
            except Exception:  # noqa: BLE001 — one register that won't read never stops the run
                moved = None
            if moved:
                found.append({**{k: a[k] for k in ("company_number", "company_name", "tracked")}, "id": f"bank_switch:{a['company_number']}:{moved[2][:10]}",
                              "at": moved[2], "kind": "bank_switch", "title": f"Changed bank: {moved[0]} → {moved[1]}",
                              "detail": f"all-assets charge to {moved[0]} paid off, new one to {moved[1]}",
                              "url": company_url(a["company_number"]) + "/charges", "hot": True})
    found += [f for f in funding_rounds(merge_alerts(alerts, found)) if f["id"] not in {a["id"] for a in alerts}]
    old_ids = {a["id"] for a in alerts}
    alerts = keep_fd_finds(merge_alerts(alerts, found), tracked)
    published = {a["id"] for a in alerts}
    fresh = [a for a in found if a["id"] not in old_ids and a["id"] in published]
    sent = send_hot([a for a in fresh if a.get("hot") and (a["tracked"] or a["kind"] in ("fx_charge", "pe_debt"))],
                    "New hot alerts from Companies House") if args.telegram else "nothing (test run)"
    _save(args.state, state)
    _save(args.alerts, {"made_at": now.isoformat(), "count": len(alerts), "items": alerts})
    _save(args.discoveries, {"made_at": now.isoformat(), "rows": sorted(rows.values(), key=lambda r: r.get("discovered", ""), reverse=True)[:500]})
    kinds: dict[str, int] = {}
    for a in fresh:
        kinds[a["kind"]] = kinds.get(a["kind"], 0) + 1
    print(f"New alerts: {len(fresh)} ({', '.join(f'{k} {n}' for k, n in sorted(kinds.items())) or 'none'}); "
          f"news checks {news_checked}; charges registers read {len(checked)}; sent: {sent}; discoveries on file {len(rows)} "
          f"(new finance directors not on the lists: {fd_finds} new, {min(len(fd_rows), FD_FINDS_MAX)} on file); tracked companies {len(tracked):,}")


if __name__ == "__main__":
    main()
