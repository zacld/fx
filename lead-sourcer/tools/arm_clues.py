"""
tools/arm_clues.py — where a foreign group's UK arm has its money run, read from the whole of its latest accounts (Zac,
12 Dec 2026, after the best lead yet — a foreign group's UK sales arm — became a meeting: "why can't the scanner do
this"). The dashboard's UK-arms block (src/accounts/control.js ukArmFit) leaves out an arm whose accounts say the group
runs its money; a hand check of 20 candidates found the sentences that say so — a group cash pool, an exchange rate the
group sets and invoices in sterling, hedges with the parent as counterparty — on pages the nightly finder never reads
in scanned accounts (it OCRs the first pages, the profit and loss account and the FX notes). This reads every page:
the text layer, else OCR (pdftoppm + tesseract, installed by the workflow), at most --pages a filing.

    python3 tools/arm_clues.py --candidates arm_candidates.json --cache arm_clues_cache.json --out arm_clues.json \
        --max 60 --minutes 30

The candidates are the dashboard's own UK-arm matches, best first (scripts/rank-leads.mjs). Kept per company:
{clues: "side|kind|quote ‖ …" (sourcer/control.py) or "", how: ixbrl | pdf | scanned pdf, read}; read again after
RETRY_DAYS (new accounts get filed). Companies House's free API, no search, no AI. Prints counts only.
"""

from __future__ import annotations

import argparse
import glob
import html
import json
import os
import re
import sys
import tempfile
import time
from datetime import date, timedelta

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from sourcer import accounts, companies_house, control, pdf  # noqa: E402

RETRY_DAYS = 180


def _load(path: str, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError, TypeError):
        return default


def due(entry: dict | None, today: date) -> bool:
    if not entry:
        return True
    try:
        return date.fromisoformat(entry.get("read", "2000-01-01")) < today - timedelta(days=RETRY_DAYS)
    except ValueError:
        return True


def queue_of(candidates: list, cache: dict, today: date) -> list:
    """The candidates not read lately, best first, each once."""
    seen: set = set()
    return [n for n in candidates if isinstance(n, str) and not (n in seen or seen.add(n)) and due(cache.get(n), today)]


def ocr_all(data: bytes, max_pages: int) -> str:
    """Every page's text by OCR (150 dpi, one page at a time), pages joined by form feeds; "" without OCR."""
    if not data or not pdf.ocr_available():
        return ""
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "accounts.pdf")
        with open(path, "wb") as f:
            f.write(data)
        pages = []
        for number in range(1, min(pdf._page_count(path), max_pages) + 1):
            stem = os.path.join(tmp, f"p{number}")
            pdf._run(["pdftoppm", "-r", "150", "-gray", "-f", str(number), "-l", str(number), "-png", path, stem])
            images = sorted(glob.glob(stem + "*.png"))
            pages.append(pdf._run(["tesseract", images[0], "stdout", "--psm", "6"]) if images else "")
        return "\f".join(pages)


def accounts_text(company_number: str, key: str, max_pages: int) -> tuple[str, str]:
    """(the latest accounts' whole text, how it was read) — "" when there are none or nothing could be read."""
    filing = accounts.latest_accounts_filing(company_number, key)
    document_id = ((filing or {}).get("links") or {}).get("document_metadata", "").rstrip("/").rsplit("/", 1)[-1]
    if not document_id:
        return "", ""
    document = None if filing.get("paper_filed") else accounts.fetch_ixbrl(document_id, key)
    if document:
        return html.unescape(re.sub(r"<[^>]*>", " ", document.decode("utf-8", "replace"))), "ixbrl"
    data = accounts.fetch_pdf(document_id, key) or b""
    text, how = pdf.to_text(data)
    if how == "pdf":
        return text, how
    return ocr_all(data, max_pages), "scanned pdf"


def read_one(text: str) -> str:
    return control.text_evidence(" ".join(text.split()))["control_clues"] if text else ""


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--candidates", required=True)
    ap.add_argument("--cache", default="")
    ap.add_argument("--out", required=True)
    ap.add_argument("--max", type=int, default=60)
    ap.add_argument("--minutes", type=float, default=30)
    ap.add_argument("--pages", type=int, default=45)
    args = ap.parse_args()

    today = date.today()
    cache = dict((_load(args.cache, {}) or {}).get("companies", {}))
    candidates = _load(args.candidates, {})
    candidates = candidates.get("companies", []) if isinstance(candidates, dict) else candidates
    key = companies_house.get_api_key()
    queue = queue_of(candidates or [], cache, today)
    if not key or not pdf.available():
        print(f"UK arms' accounts: {'no COMPANIES_HOUSE_API_KEY' if not key else 'pdftotext not installed'} — skipped "
              f"({len(queue)} waiting)")
        json.dump({"made_at": today.isoformat(), "companies": cache}, open(args.out, "w"))
        return
    started = time.monotonic()
    read = failed = 0
    kinds: dict = {}
    hows: dict = {}
    for n in queue[:args.max]:
        if time.monotonic() - started > args.minutes * 60:
            break
        try:
            text, how = accounts_text(n, key, args.pages)
        except Exception as e:  # noqa: BLE001 — one bad filing never stops the run
            failed += 1
            print(f"  not read ({type(e).__name__})")   # never the company: the list starts with the best leads
            continue
        read += 1
        clues = read_one(text)
        cache[n] = {"clues": clues, "how": how or "none", "read": today.isoformat()}
        hows[how or "none"] = hows.get(how or "none", 0) + 1
        for entry in filter(None, clues.split(" ‖ ")):
            k = "|".join(entry.split("|")[:2])
            kinds[k] = kinds.get(k, 0) + 1
    json.dump({"made_at": today.isoformat(), "companies": cache}, open(args.out, "w"))
    abroad = sum(1 for e in cache.values() if "abroad|" in (e.get("clues") or ""))
    print(f"UK arms' accounts: {read} read this run ({', '.join(f'{k} {v}' for k, v in sorted(hows.items())) or 'none'}), "
          f"{failed} failed, {round((time.monotonic() - started) / 60, 1)} min; clues found: "
          f"{', '.join(f'{k} {v}' for k, v in sorted(kinds.items())) or 'none'}; {len(cache)} read in all, {abroad} with a "
          f"sign the group runs the money; {max(0, len(queue) - read - failed)} still to read")


if __name__ == "__main__":
    main()
