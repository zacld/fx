"""
tools/going_abroad.py — the dashboard's "Going abroad" section, filled for every lead now rather than as the nightly
finder gets round to reading each company's accounts again (it re-reads ~100 known companies a night; Zac, 16 Dec 2026:
"give it its own section on the dash … will review all leads tomorrow").

For each lead, best first: its latest accounts — the text layer, else OCR of the first --pages pages (the strategic and
directors' reports, where a move abroad is written up) — read by the same rule the finder uses
(sourcer/fx_notes.py expansion_items: "incorporated a new subsidiary in Germany", "opened its first office in the US",
"plans to open a warehouse in Spain"). Kept per company: {expanding_abroad, evidence, url, filed, how, read}; read
again after RETRY_DAYS or when newer accounts are filed. Companies House's free API, no search, no AI. The log prints
counts and the companies found with their countries (public accounts; never a person).

    python3 tools/going_abroad.py --candidates abroad_candidates.json --cache going_abroad_cache.json \
        --out going_abroad.json --minutes 60
"""

from __future__ import annotations

import argparse
import json
import os
import signal
import sys
import time
from datetime import date, timedelta

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from sourcer import accounts, companies_house, fx_notes, pdf  # noqa: E402
from tools.arm_clues import ocr_all  # noqa: E402

RETRY_DAYS = 120
# the most one company may take (a scanned filing's OCR, or Companies House's rate-limit waits while another workflow uses
# the key): past it the company is left for the next run, so a run always ends near --minutes and saves its reads (the
# first live runs, 16 Dec 2026: one ran past GitHub's limit and was cancelled with nothing saved)
COMPANY_SECONDS = 240


class _TooLong(BaseException):   # not an Exception: the readers' own "except Exception" mustn't swallow it
    pass


def _too_long(signum, frame):
    raise _TooLong()
# bumped when the rule changes: the companies it found are read again by the new rule (non-finds wait their RETRY_DAYS)
READER = "2026-12-16c"


def _load(path: str, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError, TypeError):
        return default


def due(entry: dict | None, today: date, filed: str = "") -> bool:
    """Not read yet, read before newer accounts were filed, a find made by an older rule, or read more than RETRY_DAYS ago."""
    if not entry:
        return True
    if entry.get("expanding_abroad") and entry.get("v") != READER:
        return True
    if filed and entry.get("filed") and filed > entry["filed"]:
        return True
    try:
        return date.fromisoformat(entry.get("read", "2000-01-01")) < today - timedelta(days=RETRY_DAYS)
    except ValueError:
        return True


def queue_of(candidates: list, cache: dict, today: date) -> list:
    """[(number, filed)] not read lately, best first, each once. A candidate is a number or {n, filed}."""
    seen: set = set()
    out = []
    for c in candidates:
        n, filed = (c, "") if isinstance(c, str) else (str((c or {}).get("n") or ""), str((c or {}).get("filed") or ""))
        if n and n not in seen and due(cache.get(n), today, filed):
            seen.add(n)
            out.append((n, filed))
    return out


def accounts_pages(company_number: str, key: str, max_pages: int) -> tuple[list[str], str, str, str]:
    """(the latest accounts' pages of text, how read, the public document link, the filing date)."""
    filing = accounts.latest_accounts_filing(company_number, key)
    if not filing:
        return [], "", "", ""
    url = accounts.filing_document_url(company_number, filing)
    filed = str(filing.get("date") or "")
    document_id = ((filing.get("links") or {}).get("document_metadata", "")).rstrip("/").rsplit("/", 1)[-1]
    if not document_id:
        return [], "", url, filed
    document = None if filing.get("paper_filed") else accounts.fetch_ixbrl(document_id, key)
    if document:
        # laid out as the finder reads it: a line per paragraph and table row
        return [accounts.ixbrl_table_text(document.decode("utf-8", "replace"))], "ixbrl", url, filed
    data = accounts.fetch_pdf(document_id, key) or b""
    text, how = pdf.to_text(data)
    if how == "pdf":
        return text.split("\f"), how, url, filed
    return ocr_all(data, max_pages).split("\f"), "scanned pdf", url, filed


def read_one(pages: list[str], url: str) -> dict:
    """{expanding_abroad, evidence} from the pages, or {} when they say nothing of the kind."""
    if not any(p.strip() for p in pages):
        return {}
    cols = fx_notes.columns(fx_notes.read(pages), "", url)
    if not cols.get("expanding_abroad"):
        return {}
    return {"expanding_abroad": cols["expanding_abroad"], "evidence": cols.get("expanding_abroad_evidence", "")}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--candidates", required=True, help="numbers (or {n, filed}), best lead first")
    ap.add_argument("--cache", default="")
    ap.add_argument("--out", required=True)
    ap.add_argument("--max", type=int, default=100000)
    ap.add_argument("--minutes", type=float, default=60)
    ap.add_argument("--pages", type=int, default=14, help="pages OCR'd of a scanned filing (the reports come first)")
    args = ap.parse_args()

    today = date.today()
    cache = dict((_load(args.cache, {}) or {}).get("companies", {}))
    candidates = _load(args.candidates, [])
    candidates = candidates.get("companies", []) if isinstance(candidates, dict) else candidates
    key = companies_house.get_api_key()
    queue = queue_of(candidates or [], cache, today)
    if not key or not pdf.available():
        print(f"Going abroad: {'no COMPANIES_HOUSE_API_KEY' if not key else 'pdftotext not installed'} — skipped "
              f"({len(queue)} waiting)")
        json.dump({"made_at": today.isoformat(), "companies": cache}, open(args.out, "w"))
        return
    started = time.monotonic()
    read = failed = slow = 0
    hows: dict = {}
    found_now = []
    save = lambda: json.dump({"made_at": today.isoformat(), "companies": cache}, open(args.out, "w"))  # noqa: E731
    # a stop from outside (GitHub's step limit) saves what was read before it goes
    signal.signal(signal.SIGTERM, lambda *_: (save(), sys.exit(1)))
    signal.signal(signal.SIGALRM, _too_long)
    for n, listed_filed in queue[:args.max]:
        if time.monotonic() - started > args.minutes * 60:
            break
        signal.alarm(COMPANY_SECONDS)
        try:
            pages, how, url, filed = accounts_pages(n, key, args.pages)
        except _TooLong:
            slow += 1
            print(f"  left for the next run (over {COMPANY_SECONDS} s)")
            continue
        except Exception as e:  # noqa: BLE001 — one bad filing never stops the run
            failed += 1
            print(f"  not read ({type(e).__name__})")
            continue
        finally:
            signal.alarm(0)
        read += 1
        got = read_one(pages, url)
        # the later of the two dates: the Accounts list's date can run ahead of the filing read, and a company whose
        # list date stayed ahead was read again every hour (16 Dec 2026)
        cache[n] = {**got, "url": url, "filed": max(filed, listed_filed or ""), "how": how or "none", "read": today.isoformat(), "v": READER}
        hows[how or "none"] = hows.get(how or "none", 0) + 1
        if got:
            found_now.append((n, got["expanding_abroad"]))
        if read % 25 == 0:
            save()   # a cut-off run keeps its reads
        if read % 100 == 0:
            print(f"  {read} read, {len(found_now)} going abroad so far, {round((time.monotonic() - started) / 60, 1)} min")
    save()
    total = sum(1 for e in cache.values() if e.get("expanding_abroad"))
    print(f"Going abroad: {read} read this run ({', '.join(f'{k} {v}' for k, v in sorted(hows.items())) or 'none'}), "
          f"{failed} failed, {slow} left as slow, {round((time.monotonic() - started) / 60, 1)} min; {len(found_now)} found this run, "
          f"{total} of {len(cache)} read in all; {max(0, len(queue) - read)} still to read")
    for n, what in found_now[:60]:   # company numbers and countries only: public accounts, no people
        print(f"  {n}  {what[:120]}")


if __name__ == "__main__":
    main()
