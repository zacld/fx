#!/usr/bin/env python3
"""
main.py — FX lead sourcer: UK companies with foreign-currency flows, sized
for a bank FX desk (core band £20m–£300m turnover).

For each company: the evidence that it pays or is paid in foreign currency,
which currencies most likely, roughly how much a year, who it banks with,
its best finance contact (FD, CFO, financial controller, treasurer) and
lead director.

How:
  1. Candidates — companies in the FX niches (config/fx_niches.json) with
     medium, large ("full") or group accounts, plus every company HMRC
     customs records show importing or exporting. Sources: HMRC's monthly
     importer/exporter files and Companies House's free monthly bulk file,
     matched on name and postcode (or the search API, a capped sample).
  2. Size — turnover from the latest filed accounts (iXBRL). Under the
     floor: dropped. Core / Above / Below the band otherwise.
  3. Currency — the company's commodity codes x where the UK trades each
     code (HMRC trade statistics), each country mapped to its usual
     invoicing currency: "EUR 62%, USD 38%".
  4. Wallet — purchases (cost of sales, else 70% of turnover) x an import
     share, plus turnover x an export share, banded by how regularly the
     company shows up in customs records. A range, with its basis.
  5. Bank — the "Bankers" line in the accounts and the charges register:
     main bank, type, new charges in the last year, and (with --own-bank)
     whether it's already your client.
  6. People — the best finance contact, from (strongest first) a filed
     occupation, a finance title in the accounts, the company's own
     website, the company secretary, the director who signed the accounts;
     plus the lead director and owners (PSCs).

No AI calls, no LinkedIn or social sites, no phone lookups, no outreach.
Public HMRC and Companies House data, plus — only when those name no
finance person — up to 4 pages of the company's own website.

Usage:
  export COMPANIES_HOUSE_API_KEY=...         # needed for accounts, directors, owners, charges
  python3 main.py                             # every niche + customs traders -> fx_companies.xlsx
  python3 main.py --own-bank Barclays         # flag Barclays' existing clients
  python3 main.py --band-min 10000000 --band-max 100000000
  python3 main.py --niches european-wine-importers,spirits-importers
  python3 main.py --max-enrich 200            # check 200 companies; the rest ship unchecked
  python3 main.py --list-niches
Without --bulk-file the bulk file (~470MB) is downloaded once a month into
~/.cache/fx-lead-sourcer; HMRC files are cached under ~/.cache/fx-lead-sourcer/hmrc.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import sys
import threading
import time
from collections import Counter
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from typing import Optional, Union

from sourcer import (
    accounts, banks, bulk, companies_house, currency, excel, filings, fx_notes, group as groups, hmrc, hooks, hub, incumbent,
    matching, niches as niche_rules,
    news, pdf, pe, people, control, profiles, qualify, register_cache, registries, roles, signals, timing, triggers, website)

CSV_FIELDS = [
    "section",
    "company_name",
    "company_number",
    "trading_as",
    "finance_contact",
    "finance_contact_role",
    "finance_contact_source",
    "finance_contact_confidence",
    "finance_contact_evidence",
    "finance_contact_clues",
    "verify_finance_contact_url",
    "linkedin_search_url",
    "lead_director",
    "lead_director_occupation",
    "triggers",
    "when_to_call",
    "planning_window_now",
    "qualified",
    "qualify_reason",
    "warm_route",
    "fact_1",
    "fact_2",
    "main_currency",
    "currency_direction",
    "currency_evidence",
    "currency_confidence",
    "currency_source",
    "opener",
    "filed_fx_score",
    "filed_fx",
    "currencies_in_accounts",
    "currencies_in_accounts_evidence",
    "fx_forwards",
    "fx_forwards_evidence",
    "fx_balances",
    "fx_sensitivity",
    "turnover_regions",
    "fx_estimate",
    "incumbent_bank",
    "facility_ends",
    "facility_ends_evidence",
    "lenders",
    "fx_today",
    "fx_today_evidence",
    "regional_role",
    "regional_role_kind",
    "regional_role_evidence",
    "regional_role_url",
    "turnover_gbp",
    "turnover_period_end",
    "turnover_basis",
    "turnover_source",
    "turnover_check",
    "turnover_url",
    "former_finance_director",
    "fx_wallet_low_gbp",
    "fx_wallet_high_gbp",
    "fx_wallet_basis",
    "import_currencies",
    "export_currencies",
    "currency_pairs",
    "trade_countries",
    "main_bank",
    "bank_type",
    "banking_relationships",
    "own_bank_client",
    "pe_backed",
    "pe_backed_evidence",
    "new_fd_in_accounts",
    "new_fd_in_accounts_evidence",
    "control_clues",
    "board_line",
    # 30 Dec 2026 (Zac, of the owned-abroad ones he marks down: "barely any people working in the UK, no UK bank and no
    # obvious FD that lives in the UK"): the staff its accounts report, and where its named finance person lives (the
    # register's country of residence, when they are an officer) — read by the page's second check (control.js)
    "employees",
    "finance_contact_based",
    "ultimate_parent",
    "ultimate_parent_country",
    "ultimate_parent_evidence",
    "group_parent",
    "group_companies_in_list",
    "group_fx_wallet_high_gbp",
    "parent_finance_contact",
    "fx_evidence_score",
    "fx_evidence_level",
    "fx_evidence",
    "untapped_score",
    "untapped_level",
    "untapped_reasons",
    "family_run",
    "fx_niche",
    "found_via",
    "found_via_url",
    "fx_exposure",
    "call_angle",
    "hmrc_import_months",
    "hmrc_export_months",
    "hmrc_goods",
    "hmrc_match",
    "fx_gain_loss_gbp",
    "fx_gain_loss_prior_gbp",
    "fx_gain_loss_check",
    "fx_gain_loss_evidence",
    "recent_fx_loss",
    "accounts_filed_on",
    "turnover_growth",
    "overseas_turnover_share",
    "overseas_turnover_share_prior",
    "cost_of_sales_gbp",
    "cash_gbp",
    "bank_borrowings_gbp",
    "net_assets_gbp",
    "auditor",
    "auditor_tier",
    "size_basis",
    "accounts_category",
    "accounts_format",
    "all_directors",
    "company_secretary",
    "accounts_signed_by",
    "website",
    "generic_emails",
    "owners",
    "sic_codes",
    "incorporated_on",
    "postcode",
    "registered_address",
    "companies_house_url",
    "accounts_url",
    "fx_gain_loss_url",
    "incumbent_bank_url",
    "fx_today_url",
    "fx_notes_url",
    "turnover_regions_url",
    "group_parent_accounts",
    "group_fx",
    "group_fx_score",
    "group_fx_url",
    "run_from_abroad",
    "reporting_currency",
    "reporting_currency_evidence",
    "subsidiaries_abroad",
    "subsidiaries_abroad_evidence",
    "expanding_abroad",
    "expanding_abroad_evidence",
    "fx_borrowings",
    "fx_borrowings_evidence",
]

_HERE = os.path.dirname(os.path.abspath(__file__))

DEFAULT_OUTPUT = "fx_companies.xlsx"
DEFAULT_NICHES_FILE = os.path.join(_HERE, "config", "fx_niches.json")
# The target band: mid-market and lower-corporate clients for a bank's FX desk.
DEFAULT_BAND_MIN = 20_000_000   # the desk's sweet spot, Nov 2026: £20m–£300m
DEFAULT_BAND_MAX = 300_000_000
DEFAULT_MIN_TURNOVER = DEFAULT_BAND_MIN    # floor: filed turnover under this is dropped (unless big on FX, below)
# The desk's measure is FX, not turnover (Zac, 25 Nov 2026: "it doesn't have to be 25 mill turnover, it's 5 mil FX …
# we can go after companies who have less than 25m turnover"): a company under the floor is still kept when its
# estimated FX a year — currency.wallet's high end, from its customs imports / exports and a filed split of its sales
# abroad — reaches FX_SIZE_MIN, from FX_SIZE_FLOOR of filed turnover up (under that, £5m of FX would be most of what it
# turns over). FX_SIZE_MIN=0 switches it off.
FX_SIZE_MIN = int(os.environ.get("FX_SIZE_MIN", "5000000"))
FX_SIZE_FLOOR = int(os.environ.get("FX_SIZE_FLOOR", "10000000"))
SMALL_COMPANY_MAX_TURNOVER = 15_000_000    # small-company accounts limit (from April 2025)
DEFAULT_HMRC_MONTHS = 12
DEFAULT_MIN_TRADE_MONTHS = 3               # small-accounts companies need this many months of customs records
DEFAULT_MAX_PER_SIC = 25  # search API source only
# Stop starting new companies after this many minutes, so the workflow's later steps (and its
# cache save) always run; the list is then marked partial (PARTIAL_FILE) and not uploaded.
FINDER_BUDGET_MIN = float(os.environ.get("FINDER_BUDGET_MIN", "0"))
PARTIAL_FILE = "finder_partial.txt"
CH_WORKERS = int(os.environ.get("CH_WORKERS", "4"))  # companies checked at once (API calls still rate-limited)

# Last-accounts categories that put a company in the frame. Medium, large
# ("full") and group filers are kept unless their filed turnover is under
# the minimum. Audit-exempt subsidiaries can be any size, so they're kept
# only when filed turnover confirms it. Everything else — small, micro,
# dormant, abridged — is under the size or files no figures to tell.
# Listed in checking order: large ("full") first — mostly inside the
# £20m–£300m band — then medium (up to £54m), then group parents.
LIKELY_CATEGORIES = ("full", "medium", "group")
CONFIRM_CATEGORIES = ("audit-exemption-subsidiary",)
CANDIDATE_CATEGORIES = LIKELY_CATEGORIES + CONFIRM_CATEGORIES
# Small-company accounts rarely show turnover, so these only come in with
# HMRC customs records proving regular trade — the family-firm pool.
SMALL_TRADER_CATEGORIES = ("small", "total-exemption-full", "audited-abridged", "unaudited-abridged", "partial-exemption")
_CATEGORY_ORDER = {c: i for i, c in enumerate(CANDIDATE_CATEGORIES)}


def _millions(value: int) -> str:
    return f"£{value / 1e6:g}m"


def sections(band_min: int = DEFAULT_BAND_MIN, band_max: int = DEFAULT_BAND_MAX) -> tuple[str, str, str]:
    """(core, above, below) section labels for a turnover band."""
    return (f"Core ({_millions(band_min)}–{_millions(band_max)})", f"Above ({_millions(band_max)}+)",
            f"Below (under {_millions(band_min)})")


SECTION_CORE, SECTION_ABOVE, SECTION_BELOW = sections()


# ---------------------------------------------------------------------------
# Shared helpers
# ---------------------------------------------------------------------------

def new_row(**overrides) -> dict:
    row = {field: "" for field in CSV_FIELDS}
    row.update(overrides)
    return row


def write_csv(rows: list[dict], output_path: str) -> None:
    with open(output_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=CSV_FIELDS)
        writer.writeheader()
        writer.writerows(rows)


def write_output(rows: list[dict], output_path: str, band: tuple[int, int] = (DEFAULT_BAND_MIN, DEFAULT_BAND_MAX)) -> None:
    """An Excel workbook (opens in Google Sheets too) for .xlsx paths, else CSV."""
    if output_path.lower().endswith(".xlsx"):
        excel.write_workbook(rows, CSV_FIELDS, output_path, section_order=sections(*band))
    else:
        write_csv(rows, output_path)


def parse_niche_ids(value: Union[str, list, None]) -> Optional[list[str]]:
    """Niche ids from a comma-separated string or a list; None means every niche."""
    if value is None or value == "":
        return None
    items = value.split(",") if isinstance(value, str) else value
    if not isinstance(items, list):
        raise ValueError("niches must be a list of niche ids or a comma-separated string")
    ids = [str(i).strip() for i in items if str(i).strip()]
    return ids or None


def parse_positive_int(value, name: str) -> Optional[int]:
    """A positive int, or None if not given. Raises ValueError otherwise."""
    if value is None or value == "":
        return None
    try:
        n = int(value)
    except (TypeError, ValueError):
        raise ValueError(f"{name} must be a positive integer") from None
    if n < 1:
        raise ValueError(f"{name} must be a positive integer")
    return n


def options_from_request(body) -> dict:
    """
    run_pipeline() options from an HTTP JSON body — shared by server.py and
    api/run.py. Body: {"niches": [id, ...] or "id,id", "max_per_sic": int,
    "min_turnover": int, "turnover_check": bool, "max_enrich": int,
    "own_bank": str}, all optional. Raises ValueError (-> HTTP 400) on anything invalid.
    """
    if not isinstance(body, dict):
        raise ValueError("JSON body must be an object")
    options = {
        "niche_ids": parse_niche_ids(body.get("niches")),
        "max_per_sic": parse_positive_int(body.get("max_per_sic"), "max_per_sic"),
        "min_turnover": parse_positive_int(body.get("min_turnover"), "min_turnover") or DEFAULT_MIN_TURNOVER,
        "turnover_check": bool(body.get("turnover_check", True)),
        "max_enrich": parse_positive_int(body.get("max_enrich"), "max_enrich"),
    }
    if body.get("own_bank"):
        options["own_bank"] = str(body["own_bank"]).strip()
    if options["niche_ids"]:
        load_niches(DEFAULT_NICHES_FILE, options["niche_ids"])  # unknown id -> ValueError
    return options


# ---------------------------------------------------------------------------
# Niches and candidates
# ---------------------------------------------------------------------------

def load_niches(path: str, niche_ids: Optional[list[str]] = None) -> list[dict]:
    """FX niches from `path`; only `niche_ids` if given (an unknown id raises ValueError)."""
    with open(path, encoding="utf-8") as f:
        niches = json.load(f).get("niches", [])
    if niche_ids:
        unknown = sorted(set(niche_ids) - {n["id"] for n in niches})
        if unknown:
            raise ValueError(f"unknown niche id(s): {', '.join(unknown)} — see --list-niches")
        wanted = set(niche_ids)
        niches = [n for n in niches if n["id"] in wanted]
    return niches


def best_niche(company_sics: list[str], candidates: list[dict]) -> dict:
    """
    The candidate niche sharing the most SIC codes with the company, so a
    company registered under a code several niches share lands in the niche
    that fits it best. Ties go to the niche listed first.
    """
    sics = set(company_sics)
    return max(candidates, key=lambda n: len(sics & set(n.get("sic_codes", []))))


def candidates_from_api(niches: list[dict], max_per_sic: int, api_key: str) -> list[dict]:
    """
    Up to `max_per_sic` companies per SIC code from the search API, each
    with its last accounts from a profile call — a sample, not the full set.
    """
    found: dict[str, dict] = {}
    searched: set[str] = set()
    for niche in niches:
        for sic in map(str, niche.get("sic_codes", [])):
            if sic in searched:
                continue
            searched.add(sic)
            print(f"  SIC {sic}…", end=" ", flush=True)
            items = companies_house.search_by_sic(sic, api_key, max_per_sic, "active")
            print(f"{len(items)} results")
            for item in items:
                if item.get("company_number"):
                    found.setdefault(item["company_number"], item)

    candidates = []
    for number, item in found.items():
        company_type = item.get("company_type") or ""
        if "guarant" in company_type or "charit" in company_type:
            continue
        last_accounts = companies_house.get_last_accounts(number, api_key)
        if last_accounts["accounts_category"] not in CANDIDATE_CATEGORIES:
            continue
        address = item.get("registered_office_address") or {}
        candidates.append({
            "company_number": number,
            "company_name": item.get("company_name", ""),
            "sic_codes": [str(s) for s in item.get("sic_codes") or []],
            **last_accounts,
            "incorporated_on": item.get("date_of_creation", ""),
            "postcode": address.get("postal_code", ""),
            "registered_address": companies_house.format_address(address),
        })
    return candidates


# ---------------------------------------------------------------------------
# Rows
# ---------------------------------------------------------------------------

def describe_size(category: str, turnover: Optional[dict], turnover_checked: bool, facts: Optional[dict] = None) -> str:
    f = facts or {}
    if turnover:
        what = f" ({f['turnover_basis']})" if f.get("turnover_basis") else ""
        return f"filed turnover{what} £{turnover['turnover'] / 1e6:,.1f}m (accounts to {turnover['period_end']})"
    if turnover_checked and f.get("turnover_check"):
        return f"last accounts filed as {category}; {f['turnover_check']}"
    found = "not in the filing" if turnover_checked else "not checked"
    return f"last accounts filed as {category}; turnover {found}"


def turnover_columns(f: dict, turnover: Optional[dict], number: str) -> dict:
    """
    Where the turnover figure came from (turnover_source, turnover_basis group/company, turnover_url: the accounts at
    its page), or, with no figure, why not (turnover_check: "turnover not disclosed: …"). Never an estimate.
    """
    url = f.get("accounts_url") or ""
    page = f.get("turnover_page") or 0
    # the accounts document at the figure's page; without the document's link, the company's accounts filings
    at_page = f"{url}#page={page}" if url and page else url or accounts.accounts_links(number, f)["accounts_url"]
    if turnover:
        source = f.get("turnover_source") or ("tagged in the accounts (iXBRL)" if f.get("format") == "ixbrl" else
                                              "accounts text")
        return {"turnover_basis": f.get("turnover_basis", ""), "turnover_source": source, "turnover_url": at_page,
                "turnover_check": ""}
    check = f.get("turnover_check") or ("" if f else "accounts not read")
    return {"turnover_basis": "", "turnover_source": "", "turnover_url": at_page if check else "",
            "turnover_check": check}


def group_turnover_columns(group: dict) -> dict:
    """The group's turnover standing in for a subsidiary's own (none filed or read), saying whose it is."""
    g = group.get("facts") or {}
    url = g.get("accounts_url") or ""
    page = g.get("turnover_page") or 0
    return {"turnover_basis": "group", "turnover_check": "",
            "turnover_source": f"group turnover: parent {groups.label(group)}'s accounts"
                               + (f" — {g['turnover_source']}" if g.get("turnover_source") else ""),
            "turnover_url": f"{url}#page={page}" if url and page else url}


def group_columns(group: Optional[dict]) -> dict:
    """
    What the UK parent's accounts say about the group's FX, for a subsidiary: group_parent_accounts (who, group
    turnover), group_fx (forwards, currencies, how they handle FX, FX gain/loss, regions), group_fx_score (the
    parent's filed-FX proof, fx_notes.filed_proof) and group_fx_url. Blank without a UK parent that files turnover.
    """
    if not group:
        return {}
    g = group.get("facts") or {}
    url = accounts.accounts_links(group["number"], g)["accounts_url"]
    cols = fx_notes.columns(g, group["name"], url)
    today = incumbent.columns(g, [])
    fx = g.get("fx_gain_loss") if not g.get("fx_gain_loss_check") else None
    score, _ = fx_notes.filed_proof({**cols, "fx_today": today["fx_today"], "fx_gain_loss_gbp": _money(fx)})
    parts = [cols["fx_forwards"], today["fx_today"] if not cols["fx_forwards"] else "",
             f"currencies {cols['currencies_in_accounts']}" if cols["currencies_in_accounts"] else "",
             f"FX {'loss' if fx < 0 else 'gain'} {hooks.short(fx)}" if fx is not None else "",
             f"sales by region {cols['turnover_regions']}" if cols["turnover_regions"] else ""]
    return {"group_parent_accounts": f"{groups.label(group)}: group turnover {hooks.short(group['turnover'])}",
            "group_fx": "; ".join(p for p in parts if p),
            "group_fx_score": str(score) if score else "",
            "group_fx_url": cols["fx_notes_url"] or url}


def section_for(company: dict, turnover: Optional[dict], band: tuple[int, int] = (DEFAULT_BAND_MIN, DEFAULT_BAND_MAX)) -> str:
    """Core / Above / Below the turnover band; without filed turnover, medium/large/group accounts count as core."""
    core, above, below = sections(*band)
    if turnover:
        value = turnover["turnover"]
        return below if value < band[0] else above if value > band[1] else core
    return core if company["accounts_category"] in CANDIDATE_CATEGORIES else below


def fx_sized(turnover: Optional[float], facts: Optional[dict], trade: Optional[dict], fx_size_min: int = FX_SIZE_MIN,
             floor: int = FX_SIZE_FLOOR) -> Optional[dict]:
    """
    The FX wallet (currency.wallet: low, high, basis) of a company under the turnover floor that is big enough on its FX —
    filed turnover of `floor` or more and an estimated FX a year reaching `fx_size_min` at the high end — else None.
    """
    if not fx_size_min or not turnover or turnover < floor:
        return None
    f = facts or {}
    wallet = currency.wallet(turnover, f.get("cost_of_sales"), len(trade["import_months"]) if trade else 0,
                             len(trade["export_months"]) if trade else 0, overseas_share=f.get("overseas_share"))
    return wallet if wallet and wallet["high"] >= fx_size_min else None


# Companies the FX filings scan found (sourcer/filings.py) that no niche or customs record brings in.
# A company whose only niche codes are catch-alls ("non-specialised wholesale of food") — still a candidate, but no
# niche's name or measured score is claimed for it (a toothbrush wholesaler isn't a musical instrument distributor).
BROAD_SECTOR_NICHE = {
    "id": "_broad_sector", "name": "Broad wholesale / trade sector", "sic_codes": [], "currency_pairs": [],
    "exposure_reason": "Its sector code is a broad one many kinds of business share; its customs records and filed "
                       "accounts say what it trades and in which currencies.", "call_angle": "",
}
FILINGS_NICHE = {
    "id": "_fx_filings", "name": "FX in their filed accounts", "sic_codes": [], "currency_pairs": [],
    "exposure_reason": "Their own filed accounts show foreign-currency flows (the FX filings scan).", "call_angle": "",
}
# Share of a run's slots the FX filings scan's strongest finds may take before the customs and niche candidates.
FILINGS_PRIORITY_SHARE = float(os.environ.get("FILINGS_PRIORITY_SHARE", "0.7"))   # Nov 2026: 0.5 -> 0.7, to work through the filings backlog
FILINGS_PRIORITY_MIN_SCORE = 50
# The modern slavery statement registry (sourcer/mss.py): £36m+ private companies whose supply chain runs abroad or
# whose sector is goods trade, checked with the FX filings scan's finds (MSS_DISCOVERY=1, set in the finder workflow).
MSS_NICHE = {
    "id": "_modern_slavery", "name": "Supply chain abroad (modern slavery statement)", "sic_codes": [], "currency_pairs": [],
    "exposure_reason": "Its modern slavery statement (turnover £36m+) names supply-chain countries abroad or a goods-trade "
                       "sector.", "call_angle": "",
}
MSS_FOUND: dict[str, dict] = {}
# How each discovery was found (tools/ch_alerts.py's discoveries: a job advert naming currency work, a news story, a
# charge to an FX provider …) — carried onto the company's row as `found_via` / `found_via_url`, so the page can say
# where a new lead came from (Zac's brief, 19 Nov 2026: measure which sources find companies not already prospected).
FOUND_VIA: dict[str, dict] = {}
JOBS_NICHE = {
    "id": "_job_adverts", "name": "FX work in a job advert", "sic_codes": [], "currency_pairs": [],
    "exposure_reason": "It is advertising a role that names currency work (foreign-currency payments, hedging, "
                       "multi-currency accounts) — FX handled in the UK.", "call_angle": "",
}
# Companies found by what they trade (sourcer/discover.py): the Accounts page's Niche search (NICHE_SEARCH_FILE, the
# store's search_results) and lookalikes of Zac's good leads (LOOKALIKES_FILE, from niche_hits) — sized ones not on the
# lists yet are checked first, under the search's words or "Like <lead>" when no measured niche names them.
SEARCH_FOUND: dict[str, dict] = {}


def _search_niche(name: str, why: str) -> dict:
    return {"id": "_niche_search", "name": name[:90], "sic_codes": [], "currency_pairs": [], "exposure_reason": why,
            "call_angle": ""}


FX_LOSS_PRIORITY = 100_000   # an FX loss this big in the filings list: checked first in the finder, whatever its score
# Finds from the sources few bankers see (Zac's review of 22 Nov 2026: of the top 300 he took 9, the rest already known
# to the bank; none of his 21 came from the FX filings scan, a big recent FX loss draws every bank) — a job advert naming
# currency work, his Niche search, a lookalike of a lead he marked good, a company new to customs — are checked before
# the FX filings scan's strong finds: FRESH_LIFT on top of their score puts them first in the priority queue.
FRESH_LIFT = 100
FRESH_SOURCES = ("job_advert",)
# Companies from the LEI register (UK arms of foreign groups, sister companies of the groups Zac rates first) never read
# before go to the front of the priority queue, up to NEW_FIRST_MAX a night (30 Nov 2026: of 5,656 checked a night 4,900
# came from the cache and only 100 were new — the LEI finds sat behind companies already read; ~400 reads is under an
# hour of the run's time budget). The rest of them, and every company read before, keep their usual place.
NEW_FIRST_SOURCES = ("lei_register",)
NEW_FIRST_MAX = int(os.environ.get("FINDER_NEW_FIRST", "400"))   # discoveries (DISCOVERIES_FILE) by source; the Niche search, lookalikes and customs moments below count too


# The New FD & PE tab's moves (30 Dec 2026, Zac: "two leads on there yesterday … I want to improve that massively"): the
# nightly ranking's funnel found 306 companies with a new FD, a PE buyer or a new owner in 60 days and 232 of them never on
# the lists — named in the news or advertising for an FD, their discoveries waited at a score of 50 behind thousands of
# filings finds and were never checked. Every company with one of these moves in the last MOVES_DAYS (the store's alerts,
# ALERTS_FILE, and the ownership deals, DEALS_FILE) goes first, MOVE_LIFT ahead of everything, every night — a few hundred,
# most of them read from the cache — so the tab sees them. The same kinds as the tab (format.js MOVE_KINDS).
MOVE_ALERT_KINDS = ("new_fd", "news_fd", "hiring_fd", "fd_left", "pe_buyout", "new_owner_pe", "news_pe", "pe_debt",
                    "overseas_buyer", "eot", "new_owner")
MOVE_DEAL_KINDS = ("pe_buyout", "overseas_buyer", "eot")
MOVES_DAYS = 60
MOVE_LIFT = 300
MOVES: set = set()   # filled by priority_from_filings: companies with a move, for the log


def recent_moves(alerts_path: str, deals_path: str, today: Optional[date] = None) -> dict[str, dict]:
    """{company number: {"company_name", "by", "url"}} — every company with a new FD, PE buyer or new owner dated within
    MOVES_DAYS, from the alerts (ALERTS_FILE) and the ownership deals (DEALS_FILE); {} without them."""
    since = ((today or date.today()) - timedelta(days=MOVES_DAYS)).isoformat()
    out: dict[str, dict] = {}

    def load(path: str) -> list:
        try:
            with open(path or os.devnull, encoding="utf-8") as f:
                return (json.load(f) or {}).get("items") or []
        except (OSError, ValueError, AttributeError):
            return []
    for a in load(alerts_path):
        n, at = a.get("company_number", ""), str(a.get("at") or "")[:10]
        if n and a.get("kind") in MOVE_ALERT_KINDS and at >= since and a.get("title") != "New individual with significant control":
            out.setdefault(n, {"company_name": a.get("company_name", ""), "by": a.get("title") or a["kind"], "url": a.get("url", "")})
    for d in load(deals_path):
        n, at = d.get("company_number", ""), str(d.get("date") or "")[:10]
        if n and d.get("kind") in MOVE_DEAL_KINDS and at >= since:
            out.setdefault(n, {"company_name": d.get("company_name", ""), "by": d.get("detail") or d["kind"], "url": ""})
    return out


def new_first(ranked: list, found_via: dict, known, cap: Optional[int] = None) -> tuple[list, int, list]:
    """(the queue with up to `cap` never-read finds from NEW_FIRST_SOURCES moved to the front in their order, how many
    such finds weren't read yet, the ones moved) — `known(number)`: read on an earlier run (register_cache.known)."""
    cap = NEW_FIRST_MAX if cap is None else cap
    unread = [q for q in ranked if found_via.get(q[1]["company_number"], {}).get("source") in NEW_FIRST_SOURCES
              and not known(q[1]["company_number"])]
    front = unread[:cap]
    if not front:
        return ranked, len(unread), []
    moved = {id(q) for q in front}
    return front + [q for q in ranked if id(q) not in moved], len(unread), front


def priority_from_filings(path: str, min_score: int = FILINGS_PRIORITY_MIN_SCORE) -> dict[str, float]:
    """
    {company number: filed FX score} for the FX filings list's strongest finds — filed FX proof of min_score+, or
    moved up from small accounts this year — from the list as fetched from the store (filings-store.mjs get);
    {} when the file is missing or unreadable.
    """
    rows = []
    fresh: set[str] = set()   # found by a source few bankers see: FRESH_LIFT
    # the FX filings list, plus the companies the alerts job found holding a charge to an FX provider or for trade
    # finance (tools/ch_alerts.py: discoveries, DISCOVERIES_FILE) — checked like the filings list's strong finds
    # and UK companies owned from abroad that hold an LEI (tools/gleif_owners.py --finds, LEI_FINDS_FILE: an LEI is
    # needed to trade FX forwards) — a current LEI at the strong-find score, a lapsed one just under it
    for p in [path, os.environ.get("DISCOVERIES_FILE", ""), os.environ.get("LEI_FINDS_FILE", "")]:
        if not p:
            continue
        try:
            with open(p, encoding="utf-8") as f:
                got = (json.load(f) or {}).get("rows") or []
        except (OSError, ValueError):
            continue
        rows += got
        for r in got:
            if r.get("discovered_by") and r.get("company_number"):
                FOUND_VIA.setdefault(r["company_number"], {"by": r["discovered_by"], "url": r.get("source_url", ""),
                                                           "source": r.get("source", "")})
                if r.get("source") in FRESH_SOURCES:
                    fresh.add(r["company_number"])
    # purchases from the ownership register (tools/psc_deals.py, DEALS_FILE): a PE buyout or a company buying
    # subsidiaries is checked first (60), an overseas buyer or an employee ownership trust next (50)
    try:
        with open(os.environ.get("DEALS_FILE", "") or os.devnull, encoding="utf-8") as f:
            for d in (json.load(f) or {}).get("items") or []:
                rows.append({"company_number": d.get("company_number", ""), "company_name": d.get("company_name", ""),
                             "filed_fx_score": 60 if d.get("kind") in ("pe_buyout", "acquired") else 50})
    except (OSError, ValueError):
        pass
    # customs moments (tools/niche_hits.py, MOMENTS_FILE): companies new to importing / exporting, or that just started
    # the other flow, filing full / medium / group accounts and not on the lists yet — a brand-new currency flow
    try:
        with open(os.environ.get("MOMENTS_FILE", "") or os.devnull, encoding="utf-8") as f:
            for m in (json.load(f) or {}).get("items") or []:
                if not m.get("tracked") and m.get("kind") in ("new_trader", "new_import", "new_export"):
                    rows.append({"company_number": m.get("company_number", ""), "company_name": m.get("company_name", ""),
                                 "filed_fx_score": 55 if m["kind"] == "new_trader" else 50})
                    fresh.add(m.get("company_number", ""))
    except (OSError, ValueError):
        pass
    try:
        with open(os.environ.get("NICHE_SEARCH_FILE", "") or os.devnull, encoding="utf-8") as f:
            for res in ((json.load(f) or {}).get("results") or {}).values():
                for r in res.get("rows") or []:
                    n = r.get("company_number", "")
                    if not n or r.get("tracked") or r.get("accounts_category") not in ("full", "medium", "group"):
                        continue
                    rows.append({"company_number": n, "company_name": r.get("company_name", ""), "filed_fx_score": 55})
                    fresh.add(n)
                    SEARCH_FOUND.setdefault(n, _search_niche(
                        f"Niche search: {res.get('text', '')}",
                        f"Its customs records carry the goods searched for ({res.get('text', '')}) in {r.get('months')} "
                        f"months — {r.get('share')}% of what it declares."))
                    FOUND_VIA.setdefault(n, {"by": f"Niche search: {res.get('text', '')}", "url": hmrc.LATEST_PAGE, "source": "niche_search"})
    except (OSError, ValueError, AttributeError):
        pass
    try:
        with open(os.environ.get("LOOKALIKES_FILE", "") or os.devnull, encoding="utf-8") as f:
            for r in (json.load(f) or {}).get("items") or []:
                n = r.get("company_number", "")
                if not n or r.get("tracked"):
                    continue
                rows.append({"company_number": n, "company_name": r.get("company_name", ""), "filed_fx_score": 55})
                fresh.add(n)
                SEARCH_FOUND.setdefault(n, _search_niche(
                    f"Like {r.get('like_name', '')}",
                    f"Trades {r.get('shared_n')} of the same goods as {r.get('like_name', '')}, a lead you marked good."))
                FOUND_VIA.setdefault(n, {"by": f"Like {r.get('like_name', '')} ({r.get('shared_n')} goods in common)",
                                         "url": "", "source": "lookalike"})
    except (OSError, ValueError, AttributeError):
        pass
    moves = recent_moves(os.environ.get("ALERTS_FILE", ""), os.environ.get("DEALS_FILE", ""))
    MOVES.clear()
    MOVES.update(moves)
    for n, m in moves.items():
        rows.append({"company_number": n, "company_name": m["company_name"], "filed_fx_score": FILINGS_PRIORITY_MIN_SCORE})
        FOUND_VIA.setdefault(n, {"by": m["by"], "url": m["url"], "source": "move"})
    if os.environ.get("MSS_DISCOVERY", "0") == "1":   # on in the finder workflow (a network download)
        from sourcer import mss
        MSS_FOUND.update(mss.load())
        rows += [{"company_number": n, "company_name": c["name"], "filed_fx_score": c["score"]} for n, c in MSS_FOUND.items()]
        print(f"  Modern slavery statements: {len(MSS_FOUND):,} private companies in the band with a supply chain abroad "
              f"or a goods sector ({sum(1 for c in MSS_FOUND.values() if c['countries']):,} naming countries)")
    if not rows:
        return {}
    # ranked by filed FX proof (less ABROAD_RULES points when the FX is probably run abroad), moved up +25, an FX loss
    # of FX_LOSS_PRIORITY+ +20 — such a loss brings a company in whatever its score — and a find from a source few
    # bankers see FRESH_LIFT, ahead of them all
    def big_loss(r: dict) -> bool:
        try:
            return float(r.get("fx_gain_loss_gbp") or 0) <= -FX_LOSS_PRIORITY
        except ValueError:
            return False
    out: dict[str, float] = {}
    for r in rows:
        n = r.get("company_number")
        if not n or not (filings.rank_score(r) >= min_score or r.get("moved_up") or big_loss(r) or n in moves):
            continue
        score = (float(filings.rank_score(r)) + (25 if r.get("moved_up") else 0) + (20 if big_loss(r) else 0)
                 + (FRESH_LIFT if n in fresh else 0) + (MOVE_LIFT if n in moves else 0))
        out[n] = max(score, out.get(n, score))   # a company in two sources keeps its best
    return out


def trader_niche(trade: dict) -> dict:
    """A stand-in niche for proven traders outside the niche SIC codes, described by what they trade."""
    goods = hmrc.chapters(trade["import_codes"] + trade["export_codes"])
    flows = " and ".join(f for f, k in (("imports", "import_months"), ("exports", "export_months")) if trade[k])
    return {
        "id": "_hmrc_trader", "name": "Proven trader: " + ", ".join(goods), "sic_codes": [], "currency_pairs": [],
        "exposure_reason": f"HMRC customs records show regular {flows} of {', '.join(goods)}.",
        "call_angle": "",
    }


def _money(value: Optional[float]) -> str:
    return str(round(value)) if value is not None else ""


# Cached accounts read under older rules (accounts.facts_reusable) are read again, at most this many a run, so a change
# to the readers spreads over a few runs instead of blowing one run's time budget.
REREAD_MAX_PER_RUN = int(os.environ.get("FINDER_REREAD_MAX", "300"))
NO_FACTS_RETRY_DAYS = 3   # accounts that gave nothing are read again after this (FACTS_DAYS for readable ones)
FORMER_FD_TRIGGER_DAYS = 365   # a finance director who left the board within this is a trigger

# A loss on currency in accounts filed lately lifts a company in the list (logged for recalibration, like triggers).
RECENT_FX_LOSS = {"days": 183, "min_gbp": hooks.HOOK_RULES["fx_gain_loss_min_gbp"], "lift": 15}


def recent_fx_loss(fx_gain_loss: Optional[float], filed_on: str, today: date, rules: dict = RECENT_FX_LOSS) -> str:
    """"£150,512 FX loss, accounts filed 2026-09-12" when the latest accounts, filed in the last ~6 months, show
    an FX loss of at least the hook threshold; "" otherwise (a figure sent to check never counts)."""
    if fx_gain_loss is None or fx_gain_loss > -rules["min_gbp"] or not filed_on:
        return ""
    try:
        filed = date.fromisoformat(filed_on[:10])
    except ValueError:
        return ""
    if not 0 <= (today - filed).days <= rules["days"]:
        return ""
    return f"£{-fx_gain_loss:,.0f} FX loss, accounts filed {filed.isoformat()}"


def group_parent(owners: list[dict]) -> tuple[str, str]:
    """(key, label) for the company's UK parent from its corporate owners, or ("", "")."""
    for o in owners:
        if o["kind"] == "corporate" and not o.get("ceased_on"):
            number = o.get("registration_number", "").replace(" ", "").upper()
            key = number.zfill(8) if number.isdigit() else number or o["name"].upper()
            return key, f"{o['name']} ({number})" if number else o["name"]
    return "", ""


def add_group_rollup(rows: list[dict], parents: dict[str, tuple[str, str]]) -> int:
    """
    Fill the group columns for companies sharing a parent (the parent itself
    included when it's in the list): how many are in the list and their
    combined wallet. Returns the number of groups with 2+ companies.
    """
    members: dict[str, list[dict]] = defaultdict(list)
    for row in rows:
        key, _ = parents.get(row["company_number"], ("", ""))
        if key:
            members[key].append(row)
    by_number = {r["company_number"].zfill(8): r for r in rows}
    groups = 0
    for key, rows_in in members.items():
        parent_row = by_number.get(key)
        if parent_row is not None and parent_row not in rows_in:
            rows_in.append(parent_row)
        label = parents[rows_in[0]["company_number"]][1] if rows_in[0]["company_number"] in parents else key
        if len(rows_in) < 2:
            rows_in[0]["group_parent"] = label
            continue
        groups += 1
        total = sum(int(r["fx_wallet_high_gbp"] or 0) for r in rows_in)
        for r in rows_in:
            r["group_parent"] = label
            r["group_companies_in_list"] = len(rows_in)
            r["group_fx_wallet_high_gbp"] = str(total) if total else ""
            if parent_row is not None and r is not parent_row and parent_row["finance_contact"]:
                # Group treasury usually sits with the parent.
                r["parent_finance_contact"] = (f"{parent_row['finance_contact']} ({parent_row['finance_contact_role']}) "
                                               f"at {parent_row['company_name']}")
    return groups


def finance_contact(officers: list[dict], facts: dict, site: Optional[dict] = None,
                    news_people: Optional[list[dict]] = None, registry_people: Optional[list[dict]] = None) -> Optional[dict]:
    """people.choose_finance_contact() from everything gathered for one company."""
    site = site or {}
    return people.choose_finance_contact(
        officers, facts.get("finance_people", []), site.get("people", []), facts.get("signatory", ""),
        qualified=facts.get("qualified", []) + site.get("qualified", []), news_people=news_people or [],
        registry_people=registry_people or [])


def registry_people_for(entries: list[dict], today: date) -> list[dict]:
    """A company's registry filings, graded like news items: Confirmed when 2 years old or less."""
    cutoff = date(today.year - 2, today.month, min(today.day, 28)).isoformat()
    return [{**e, "confidence": people.CONFIRMED if e["date"] >= cutoff else people.LIKELY,
             "note": e["date"][:7]} for e in entries]


def company_row(
    niche: dict,
    company: dict,
    turnover: Optional[dict],
    directors: list[dict],
    turnover_checked: bool,
    trade: Optional[dict] = None,
    months_loaded: int = 0,
    facts: Optional[dict] = None,
    owners: Optional[list[dict]] = None,
    bank: Optional[dict] = None,
    checked: bool = True,
    trade_model: Optional[currency.TradeByCountry] = None,
    band: tuple[int, int] = (DEFAULT_BAND_MIN, DEFAULT_BAND_MAX),
    charges: Optional[list[dict]] = None,
    today: Optional[date] = None,
    site: Optional[dict] = None,
    news_people: Optional[list[dict]] = None,
    registry_people: Optional[list[dict]] = None,
    appointments: Optional[dict] = None,
    own_bank_name: str = "",
    former_fd: Optional[list[dict]] = None,
    group: Optional[dict] = None,
) -> dict:
    """
    One CSV row. `directors` may include company secretaries (they count as
    finance-contact clues, not directors); `owners` may include ceased ones
    (they count only as ownership-change triggers).
    """
    officers = directors
    directors = companies_house.directors_only(officers)
    # No turnover of its own (an audit-exempt subsidiary, or none read): its size is its group's, and says so.
    sized_by_group = bool(turnover is None and group and group.get("turnover") is not None)
    if sized_by_group:
        turnover = {"turnover": group["turnover"], "period_end": (group.get("facts") or {}).get("period_end", "")}
    site = site or {}
    history = owners or []
    owners = [o for o in history if not o.get("ceased_on")]
    bank = bank or {}
    f = facts or {}
    contact = finance_contact(officers, f, site, news_people, registry_people)
    proof = people.corroborate(contact, officers, f.get("finance_people", []), site.get("people", []),
                               f.get("signatory", ""), news_people or [], registry_people or [], appointments, today)
    lead = roles.pick_lead_director(directors, exclude=contact["officer"] if contact else None)
    secretary = next((o["name"] for o in officers if o["role"] == companies_house.SECRETARY), "")
    is_family, family_reason = signals.family_run(directors, owners)
    fx_score, fx_level, fx_lines = signals.fx_evidence(
        trade, months_loaded, facts, owners, directors, niche_match=niche.get("id") != "_hmrc_trader")
    if checked:
        un_score, un_level, un_lines = signals.untapped(
            owners, is_family, facts, company.get("incorporated_on", ""))
    else:
        un_score, un_level, un_lines = "", "", ["not checked"]
    imports = exports = import_countries = export_countries = None
    if trade and trade_model is not None:
        imports, import_countries = currency.mix(trade_model, "import", trade["import_codes"])
        exports, export_countries = currency.mix(trade_model, "export", trade["export_codes"])
    pairs = currency.pairs(imports, exports) if imports or exports else niche.get("currency_pairs", [])
    countries = "; ".join(f"{label} {currency.describe(c, top=4)}" for label, c in
                          (("from", import_countries), ("to", export_countries)) if c)
    cost_of_sales = f.get("cost_of_sales")
    wallet = currency.wallet(turnover["turnover"] if turnover else None, cost_of_sales,
                             len(trade["import_months"]) if trade else 0, len(trade["export_months"]) if trade else 0,
                             overseas_share=f.get("overseas_share"))
    events = triggers.find(history, charges or [], directors, today) if checked else []
    events += [f"new finance lead {p['name']} ({p['date'][:7]}, news) — new people review providers"
               for p in (news_people or [])[:1] if news.is_recent(p["date"], today)]
    # A finance director who left the board lately: the role changed hands (or moved off the board).
    since = ((today or date.today()) - timedelta(days=FORMER_FD_TRIGGER_DAYS)).isoformat()
    left = [f for f in (former_fd or []) if f["resigned_on"] >= since]
    events += [f"finance director {f['name']} left the board {f['resigned_on'][:7]} — a new finance lead reviews providers"
               for f in left[:1]] if checked else []
    verify_url, linkedin_url = news.verify_links(company["company_name"], contact["name"] if contact else "")
    when, planning_now = timing.when_to_call(trade, (turnover or {}).get("period_end") or f.get("period_end")
                                             or company.get("accounts_made_up_to", ""), today)
    growth = (turnover["turnover"] / f["turnover_prior"] - 1) if turnover and f.get("turnover_prior") else None
    number = company["company_number"]
    # Call hooks and currency exposure: only from records fetched above (blank when nothing qualifies).
    customs = {"imports": currency.describe(imports) if imports else "",
               "exports": currency.describe(exports) if exports else "",
               "import_months": len(trade["import_months"]) if trade else 0,
               "export_months": len(trade["export_months"]) if trade else 0,
               "dollar_goods": currency.dollar_goods(trade["import_codes"] + trade["export_codes"])
               if trade and trade_model is not None else []}
    talking = (hooks.columns(company["company_name"], f, officers, charges or [], owners, niche, news_people, today,
                             customs) if checked else {})
    # The incumbent (who holds the security, when the facility is up), how they do FX today, and qualify-out.
    if checked:
        talking.update(incumbent.columns(f, charges or [], today))
        # Each fact links to the record it came from: the accounts document (the FX line's page when known),
        # the charge on the register (the company's charges page for charges read before links were kept).
        links = accounts.accounts_links(number, f)
        talking.update(links)
        charges_page = f"{companies_house.FIND_URL}/company/{number}/charges"
        if talking["incumbent_bank"] and not talking["incumbent_bank_url"]:
            talking["incumbent_bank_url"] = charges_page
        if talking["fx_today"] and not talking["fx_today_url"]:
            talking["fx_today_url"] = charges_page if "charges register" in talking["fx_today_evidence"] else links["accounts_url"]
        talking.update(qualify.assess(owners, f, {"confidence": talking["currency_confidence"]}, talking["fx_today"],
                                      customs["import_months"] + customs["export_months"], bool(bank.get("own_bank")),
                                      own_bank_name or os.environ.get("OWN_BANK", "").strip(), triggers.investor_owner(owners)))
        talking["fx_estimate"] = hooks.size_estimate(wallet["low"], wallet["high"], wallet["basis"]) if wallet else ""
        # What the accounts' currency notes say (forwards, currencies, balances, sensitivity, turnover by region),
        # and how much the filings themselves prove about the company's FX.
        talking.update(fx_notes.columns(f, company["company_name"], links["accounts_url"]))
        # what it does for a wider group or region, and whether it runs money itself (sourcer/hub.py)
        talking.update(hub.columns(f, links["accounts_url"], hooks._source_accounts(f).replace(", tagged figure", "")))
        filed_score, filed_lines = fx_notes.filed_proof(
            {**talking, "fx_gain_loss_gbp": _money(f.get("fx_gain_loss")) if not f.get("fx_gain_loss_check") else ""})
        # the UK parent's consolidated accounts (sourcer/group.py): the group's treasury often holds the FX
        group_cols = group_columns(group)
        if group_cols.get("group_fx_score"):
            points = int(group_cols["group_fx_score"]) // 2
            filed_score += points
            filed_lines.append(f"group ({group['name']}): {group_cols['group_fx']} (+{points})")
        talking.update(filed_fx_score=str(filed_score), filed_fx=" | ".join(filed_lines), **group_cols)
        # owned from abroad, no sign of running FX locally: the decision is probably made at head office
        parent = hooks.overseas_owner(owners)
        talking["run_from_abroad"] = hooks.run_from_abroad(parent["name"], parent["country"],
                                                           {**talking, "control_clues": f.get("control_clues", "")}) if parent else ""
    # private-equity backed: a PE owner on the register, a PE house or fund named as controlling party in the accounts,
    # or a charge to a private-credit lender / loan agency (sourcer/pe.py); the owner chain above is added by the page
    pe_backed, pe_evidence = pe.backed(triggers.investor_owner(owners), charges or [], f.get("pe_sponsor", ""),
                                       f.get("pe_sponsor_evidence", ""))
    return people.weak_contact_to_clue(new_row(
        **talking,
        section=section_for(company, turnover, band),
        company_name=company["company_name"],
        company_number=number,
        triggers=" | ".join(events),
        when_to_call=when,
        planning_window_now="yes" if planning_now else "",
        pe_backed=pe_backed,
        pe_backed_evidence=pe_evidence,
        new_fd_in_accounts=f.get("new_fd_in_accounts", ""),
        new_fd_in_accounts_evidence=f.get("new_fd_in_accounts_evidence", ""),
        control_clues=f.get("control_clues", ""),
        ultimate_parent=f.get("ultimate_parent", ""),
        ultimate_parent_country=f.get("ultimate_parent_country", ""),
        ultimate_parent_evidence=f.get("ultimate_parent_evidence", ""),
        board_line=control.board_line(directors),
        fx_gain_loss_prior_gbp=_money(f.get("fx_gain_loss_prior")),
        fx_gain_loss_check=f.get("fx_gain_loss_check", ""),
        fx_gain_loss_evidence=f.get("fx_gain_loss_evidence", ""),
        turnover_growth=f"{growth * 100:+.0f}%" if growth is not None else "",
        overseas_turnover_share=f"{f['overseas_share'] * 100:.0f}%" if f.get("overseas_share") is not None else "",
        overseas_turnover_share_prior=f"{f['overseas_share_prior'] * 100:.0f}%" if f.get("overseas_share_prior") is not None else "",
        cash_gbp=_money(f.get("cash")),
        bank_borrowings_gbp=_money(f.get("bank_borrowings")),
        net_assets_gbp=_money(f.get("net_assets")),
        auditor=f.get("auditor", ""),
        auditor_tier=f.get("auditor_tier", ""),
        fx_wallet_low_gbp=str(int(round(wallet["low"], -5))) if wallet else "",
        fx_wallet_high_gbp=str(int(round(wallet["high"], -5))) if wallet else "",
        fx_wallet_basis=wallet["basis"] if wallet else ("no filed turnover" if trade else "no customs records"),
        import_currencies=currency.describe(imports) if imports else "",
        export_currencies=currency.describe(exports) if exports else "",
        trade_countries=countries,
        main_bank=bank.get("main", ""),
        bank_type=bank.get("main_type", ""),
        banking_relationships=bank.get("summary", ""),
        own_bank_client="yes" if bank.get("own_bank") else "",
        fx_evidence_score=fx_score,
        fx_evidence_level=fx_level,
        fx_evidence=" | ".join(fx_lines),
        untapped_score=un_score,
        untapped_level=un_level,
        untapped_reasons=" | ".join(un_lines),
        family_run=family_reason if is_family else "",
        fx_niche=niche.get("name", ""),
        found_via=FOUND_VIA.get(number, {}).get("by", ""),
        found_via_url=FOUND_VIA.get(number, {}).get("url", ""),
        currency_pairs="|".join(pairs),
        fx_exposure=niche.get("exposure_reason", ""),
        call_angle=niche.get("call_angle", ""),
        hmrc_import_months=len(trade["import_months"]) if trade else "",
        hmrc_export_months=len(trade["export_months"]) if trade else "",
        hmrc_goods=", ".join(hmrc.chapters(trade["import_codes"] + trade["export_codes"])) if trade else "",
        hmrc_match=trade["confidence"] if trade else "",
        turnover_gbp=str(round(turnover["turnover"])) if turnover else "",
        turnover_period_end=turnover["period_end"] if turnover else "",
        **(group_turnover_columns(group) if sized_by_group else turnover_columns(f, turnover, number) if checked else {}),
        former_finance_director="; ".join(f"{f['name']} ({f['occupation']}), left the board {f['resigned_on']}"
                                          for f in (former_fd or [])[:2]),
        fx_gain_loss_gbp=_money(f.get("fx_gain_loss")),
        recent_fx_loss=recent_fx_loss(f.get("fx_gain_loss"), f.get("filed_on") or "", today) if checked else "",
        accounts_filed_on=(f.get("filed_on") or "")[:10],
        cost_of_sales_gbp=_money(cost_of_sales),
        size_basis=describe_size(company["accounts_category"], turnover, turnover_checked, f),
        accounts_category=company["accounts_category"],
        accounts_format=f.get("format", ""),
        trading_as="; ".join(profiles.trading_names("; ".join(f"trading as {n}" for n in f.get("trading_names") or []),
                                                    company["company_name"])),
        finance_contact=contact["name"] if contact else "",
        finance_contact_role=contact["role"] if contact else "",
        finance_contact_based=((contact.get("officer") or {}).get("country_of_residence") or "").strip().title() if contact else "",
        employees=str(int(f["employees"])) if checked and f.get("employees") else "",
        finance_contact_source=contact["source"] if contact else "",
        finance_contact_confidence=proof["confidence"],
        finance_contact_evidence="; ".join(proof["evidence"]),
        finance_contact_clues=" | ".join(people.research_clues(officers, f.get("signatory", ""), contact)),
        verify_finance_contact_url=verify_url if checked else "",
        linkedin_search_url=linkedin_url if checked else "",
        company_secretary=secretary,
        accounts_signed_by=f.get("signatory", ""),
        website=site.get("website", ""),
        generic_emails="; ".join(site.get("emails", [])),
        lead_director=lead["name"] if lead else "",
        lead_director_occupation=(lead["occupation"] or lead["role"]) if lead else "",
        all_directors="; ".join(f"{d['name']} ({d['occupation'] or d['role']})" for d in directors),
        owners="; ".join(f"{o['name']} ({o['kind']}{', ' + o['country'].title() if o['country'] else ''})" for o in owners),
        sic_codes="|".join(company["sic_codes"]),
        incorporated_on=company.get("incorporated_on", ""),
        postcode=company.get("postcode", ""),
        registered_address=company.get("registered_address", ""),
        companies_house_url=f"https://find-and-update.company-information.service.gov.uk/company/{number}",
    ))


# ---------------------------------------------------------------------------
# Pipeline
# ---------------------------------------------------------------------------

def load_trade_evidence(hmrc_months: int, hmrc_files: Optional[list[str]]) -> tuple[dict, int]:
    """(traders keyed (name, postcode), number of months loaded) — empty if HMRC is off or unreachable."""
    if not hmrc_months and not hmrc_files:
        return {}, 0
    try:
        paths, since = (hmrc_files, "") if hmrc_files is not None else hmrc.download(hmrc_months)
    except Exception as e:  # noqa: BLE001 — customs evidence is a bonus; the run still works without it
        print(f"WARNING: HMRC trader files unavailable ({e}); continuing without customs evidence")
        return {}, 0
    traders = hmrc.build_traders(paths, since)
    months = {m for t in traders.values() for m in t["import_months"] | t["export_months"]}
    print(f"  HMRC: {len(traders):,} distinct traders over {len(months)} months")
    return traders, len(months)


def load_trade_model(months: int, stats_files: Optional[list[str]]) -> Optional[currency.TradeByCountry]:
    """National trade by goods x country, for the currency mix — None if unavailable."""
    try:
        paths, since = (stats_files, "") if stats_files is not None else hmrc.download(months, kind="stats")
    except Exception as e:  # noqa: BLE001 — currency mix is a bonus; the run still works without it
        print(f"WARNING: HMRC trade statistics unavailable ({e}); continuing without currency mix")
        return None
    model = currency.TradeByCountry.from_files(paths, since)
    print(f"  HMRC trade statistics: {len(model):,} commodity codes with country values")
    return model


def run_pipeline(
    niche_ids: Optional[list[str]] = None,
    niches_path: str = DEFAULT_NICHES_FILE,
    source: str = "bulk",
    bulk_file: Optional[str] = None,
    max_per_sic: Optional[int] = None,
    min_turnover: int = DEFAULT_MIN_TURNOVER,
    turnover_check: bool = True,
    max_enrich: Optional[int] = None,
    hmrc_months: int = DEFAULT_HMRC_MONTHS,
    hmrc_files: Optional[list[str]] = None,
    min_trade_months: int = DEFAULT_MIN_TRADE_MONTHS,
    band_min: int = DEFAULT_BAND_MIN,
    band_max: int = DEFAULT_BAND_MAX,
    own_bank: str = "",
    stats_files: Optional[list[str]] = None,
    today: Optional[date] = None,
    websites: bool = True,
    news_check: bool = True,
    registry_check: bool = True,
    contacts: bool = True,
    priority: Optional[dict[str, float]] = None,
    fx_size_min: int = FX_SIZE_MIN,
) -> list[dict]:
    """
    Find the companies and return one row per company (does not write a
    CSV — callers decide where output goes). Shared by the CLI, server.py
    and api/run.py so they never drift. Raises ValueError for bad options
    and FileNotFoundError for a missing niches file, before any download
    or API call. Without COMPANIES_HOUSE_API_KEY the bulk source still
    lists candidates, just without the checks or directors.

    Candidates: niche companies (SIC + medium/large/group accounts) plus, on
    the bulk source, every company HMRC customs records show importing or
    exporting regularly — including small-accounts family firms whose
    turnover isn't public (only when min_turnover is under the small-company
    limit). Companies with customs evidence are checked first.
    `priority`: {company number: filed FX score} from the FX filings scan
    (priority_from_filings) — checked before everything else, up to
    FILINGS_PRIORITY_SHARE of the run's slots, strongest first.
    """
    if source not in ("bulk", "api"):
        raise ValueError("source must be 'bulk' or 'api'")
    max_per_sic = parse_positive_int(max_per_sic, "max_per_sic") or DEFAULT_MAX_PER_SIC
    max_enrich = parse_positive_int(max_enrich, "max_enrich")
    if not os.path.exists(niches_path):
        raise FileNotFoundError(f"FX niches file not found: {niches_path}")
    niches = load_niches(niches_path, niche_ids)
    if not niche_ids:   # the trial niches the weekly measuring found (tools/niche_hits.py "emerging")
        emerging = niche_rules.load_emerging(os.environ.get("NICHE_STATS_FILE", ""))
        known = {n["id"] for n in niches}
        niches += [n for n in emerging if n["id"] not in known]
        if emerging:
            print(f"  Emerging niches (trial): {len(emerging)} — " + "; ".join(n["name"] for n in emerging[:8]))
    api_key = companies_house.get_api_key()
    if source == "api" and not api_key:
        raise ValueError("the search API source needs COMPANIES_HOUSE_API_KEY")

    if band_min >= band_max:
        raise ValueError("band_min must be under band_max")
    band = (band_min, band_max)
    today = today or date.today()
    own_bank = own_bank or os.environ.get("OWN_BANK", "").strip()
    print(f"FX Lead Sourcer — FX-exposed companies, core band {_millions(band_min)}–{_millions(band_max)}, "
          f"floor {_millions(min_turnover)}")
    print(f"  Niches: {len(niches)} | source: {source} | "
          f"Companies House key: {'set' if api_key else 'MISSING — listing candidates only, no checks or directors'}")

    trade_by_company: dict[str, dict] = {}
    months_loaded = 0
    trade_model = None
    if source == "api":
        candidates = candidates_from_api(niches, max_per_sic, api_key)
    else:
        traders, months_loaded = load_trade_evidence(hmrc_months, hmrc_files)
        path = bulk_file or bulk.download()
        print(f"  Bulk file: {path}")
        sics = {str(s) for n in niches for s in n.get("sic_codes", [])}
        candidates, by_postcode, by_name = bulk.scan(
            path, sics, set(CANDIDATE_CATEGORIES),
            postcodes={pc for _, pc in traders} or None, names={n for n, _ in traders} or None,
            numbers=set(priority or {}) or None)
        if traders:
            trade_by_company = matching.match_all(traders, by_postcode, by_name)
            print(f"  HMRC traders matched to companies: {len(trade_by_company):,} "
                  f"({sum(e['confidence'] == 'high' for e in trade_by_company.values()):,} high confidence)")
            trade_model = load_trade_model(hmrc_months or DEFAULT_HMRC_MONTHS, stats_files)
            small_ok = min_turnover < SMALL_COMPANY_MAX_TURNOVER
            known = {c["company_number"] for c in candidates}
            for number, evidence in trade_by_company.items():
                company = evidence["company"]
                months = len(evidence["import_months"] | evidence["export_months"])
                if number in known:
                    continue
                if company["accounts_category"] in CANDIDATE_CATEGORIES or (small_ok and
                        company["accounts_category"] in SMALL_TRADER_CATEGORIES and months >= min_trade_months):
                    candidates.append(company)
                    known.add(number)

    niche_position = {n["id"]: i for i, n in enumerate(niches)}
    # Measured niches (tools/niche_hits.py, NICHE_STATS_FILE): checked in score order, poor ones skipped.
    niche_stats = niche_rules.load_stats(os.environ.get("NICHE_STATS_FILE", ""))
    goods = [n for n in niches if n.get("hmrc_codes")]
    catch_all = niche_rules.catch_all_codes(niches)
    queue = []
    skipped_niches: Counter = Counter()
    for company in candidates:
        trade = trade_by_company.get(company["company_number"])
        matching_niches = [n for n in niches if set(map(str, n.get("sic_codes", []))) & set(company["sic_codes"])]
        # What its customs records show it trading beats the sector it chose for itself.
        niche = niche_rules.goods_niche(trade, goods) or niche_rules.sector_niche(company["sic_codes"], niches, catch_all, company.get("company_name", ""))
        if niche and niche_rules.dropped(niche["id"], niche_stats):
            skipped_niches[niche["id"]] += 1
            niche = None
        if niche:
            pass   # a goods or sector niche
        elif company["company_number"] in SEARCH_FOUND:
            niche = SEARCH_FOUND[company["company_number"]]   # Niche search / a lookalike of a good lead
        elif trade:
            niche = trader_niche(trade)
        elif company["company_number"] in (priority or {}):
            niche = (MSS_NICHE if company["company_number"] in MSS_FOUND
                     else JOBS_NICHE if FOUND_VIA.get(company["company_number"], {}).get("source") == "job_advert"
                     else FILINGS_NICHE)
        elif matching_niches:
            niche = BROAD_SECTOR_NICHE   # only catch-all codes: a candidate, but no niche claimed
        else:
            continue
        queue.append((niche, company, trade))
    if niche_stats:
        tiers = Counter(niche_rules.tier(q[0]["id"], niche_stats) for q in queue)
        print(f"  Niches measured {len(niche_stats)}: candidates by tier (3 best) "
              + ", ".join(f"{t}: {tiers[t]:,}" for t in (3, 2, 1, 0))
              + f"; {sum(skipped_niches.values()):,} candidates in {len(skipped_niches)} poor niches skipped")
    # Best-measured niches first, then proven traders (most months of customs records), then niche order and
    # sweet-spot accounts category, so a capped run spends its API budget where the evidence is.
    # Within a tier, emerging niches (trial niches few bankers search, niches.emerging_niches) first.
    queue.sort(key=lambda q: (
        -niche_rules.tier(q[0]["id"], niche_stats),
        not str(q[0]["id"]).startswith("emerging-"),
        -(len(q[2]["import_months"] | q[2]["export_months"]) if q[2] else 0),
        niche_position.get(q[0]["id"], len(niches)),
        _CATEGORY_ORDER.get(q[1]["accounts_category"], 99),
        q[1]["company_name"],
    ))

    budget = 0 if not api_key else len(queue) if max_enrich is None else max_enrich
    if priority:
        # The FX filings scan's strongest finds first (proven FX in their own accounts), strongest first, up to a
        # share of the slots; the rest of them wait behind the customs and niche candidates.
        ranked = sorted((q for q in queue if q[1]["company_number"] in priority),
                        key=lambda q: -priority[q[1]["company_number"]])
        ranked, unread, front = new_first(ranked, FOUND_VIA, register_cache.known)
        # the New FD & PE moves ahead of everything, the LEI register's new finds too
        ranked = [q for q in ranked if q[1]["company_number"] in MOVES] + [q for q in ranked if q[1]["company_number"] not in MOVES]
        if front:
            print(f"  LEI register: {unread:,} of its finds not read yet, {len(front):,} first tonight "
                  f"({sum(1 for q in front if 'sister company' in FOUND_VIA[q[1]['company_number']]['by']):,} sister companies)")
        quota = int(budget * FILINGS_PRIORITY_SHARE) if budget else len(ranked)
        first = {id(q) for q in ranked[:quota]}
        queue = ranked[:quota] + [q for q in queue if id(q) not in first]
        moved = sum(1 for q in ranked if q[1]["company_number"] in MOVES)
        print(f"  New FD & PE moves (last {MOVES_DAYS} days): {len(MOVES):,} companies, {moved:,} active on the register, checked first")
        print(f"  FX filings scan: {len(priority):,} strong finds, {len(ranked):,} active on the register, "
              f"{min(quota, len(ranked)):,} checked first")

    def known_out(company: dict, trade) -> str:
        """
        "under_min" / "unconfirmed" when already read (cache) and out: filed turnover under the floor, or a
        subsidiary nothing confirms (no filed turnover, no customs record, and its group's accounts — read since —
        don't put it in the band); "" otherwise.
        """
        if not turnover_check:
            return ""
        entry = register_cache.load(company["company_number"], company.get("accounts_made_up_to", ""), days=float("inf"))
        # Read under older reader rules counts too: a reader upgrade (FACTS_VERSION) mustn't put every company the
        # cache knows is out back in line for a slot — on 5 Nov that pushed 234 listed companies off the page.
        if not entry or (entry.get("facts") or {}).get("turnover_check") == accounts.TURNOVER_NOT_READ_YET:
            return ""
        value = (entry.get("facts") or {}).get("turnover")
        if value is not None:
            return "under_min" if value < min_turnover and not fx_sized(value, entry.get("facts"), trade, fx_size_min) else ""
        if "group" not in entry:
            return ""   # cached before parents were read: check it once more
        group = entry["group"] or {}
        out = (company["accounts_category"] not in LIKELY_CATEGORIES and not trade
               and not (group.get("turnover") or 0) >= min_turnover)
        return "unconfirmed" if out else ""

    # The `budget` slots go to companies still in the running: ones the cache already shows are out are still listed
    # in the stats (read from the cache, no calls) but don't take a slot, so the next candidates in line get checked.
    checked_positions: set[int] = set()
    skipped_out = 0
    out_positions: dict[int, str] = {}   # known to be out: counted from the cache, nothing read again
    for position, (_niche, company, trade) in enumerate(queue):
        if len(checked_positions) - skipped_out >= budget:
            break
        checked_positions.add(position)
        if reason := known_out(company, trade):
            out_positions[position] = reason
            skipped_out += 1
    print(f"  Candidates: {len(queue):,} ({sum(1 for q in queue if q[2]):,} with customs evidence) | "
          f"checking {len(checked_positions) - skipped_out:,}"
          + (f" (and {skipped_out:,} already known to be out, from the cache)" if skipped_out else ""))

    # gov.uk registries naming a person with a job title (gender pay gap, modern slavery): two bulk files a year.
    in_registries = registries.load(today) if registry_check and budget else {}
    if in_registries:
        print(f"  Registry filings naming a person (gender pay gap, modern slavery): {len(in_registries):,} companies")

    stats: Counter = Counter()
    pending: list[dict] = []   # company_row arguments, finished once websites are in
    parents: dict[str, tuple[str, str]] = {}
    started = time.monotonic()
    deadline = started + FINDER_BUDGET_MIN * 60 if FINDER_BUDGET_MIN > 0 else None
    spent: Counter = Counter()   # seconds and counts, for the progress line
    spent_lock = threading.Lock()

    def gather(item: tuple) -> tuple:
        """Accounts + register lookups for one company: (skip reason or "", details)."""
        position, (niche, company, trade) = item
        if position in out_positions:
            return out_positions[position], None
        checked = position in checked_positions
        if checked and deadline and time.monotonic() > deadline:
            return "time_budget", None
        number = company["company_number"]
        made_up = company.get("accounts_made_up_to", "")
        # read on an earlier run within REGISTER_CACHE_DAYS (and no newer accounts since): no Companies House calls
        cached = register_cache.load(number, made_up) if checked and turnover_check else None
        rereading = False

        def may_reread() -> bool:
            """Facts read with older rules: read again while this run's REREAD_MAX_PER_RUN lasts (counted once)."""
            nonlocal rereading
            with spent_lock:
                if not rereading and spent["reread"] < REREAD_MAX_PER_RUN:
                    spent["reread"] += 1
                    rereading = True
            return rereading

        if cached and not accounts.facts_reusable(cached) and may_reread():
            cached = None   # read with older rules: read the accounts again
        if cached and cached.get("facts") is None and time.time() - cached.get("facts_read_at", 0) > NO_FACTS_RETRY_DAYS * 86400:
            cached = None   # accounts that gave nothing: try again (see NO_FACTS_RETRY_DAYS)
        # the accounts themselves (OCR included) are kept longer: only the register goes stale weekly
        # (a filing with nothing readable stays that way: its None is kept too). The age is from when the
        # accounts were read (facts_read_at), not the file's date, which every register refresh resets.
        older = (register_cache.load(number, made_up, days=float("inf"))
                 if checked and turnover_check and not cached else None)
        now = time.time()
        # Accounts that gave nothing (None: a Document API error or timeout, or a filing with nothing readable)
        # are tried again after NO_FACTS_RETRY_DAYS, not kept for FACTS_DAYS: a passing 503 mustn't hide a
        # company's figures for three months.
        keep_days = register_cache.FACTS_DAYS if (older or {}).get("facts") else NO_FACTS_RETRY_DAYS
        current_rules = bool(older) and (accounts.facts_reusable(older) or (older.get("facts") is not None
                                                                          and not may_reread()))
        reuse = bool(older and current_rules and now - older.get("facts_read_at", now) < keep_days * 86400)
        # (entries saved before facts_read_at existed count from now)
        t0 = time.monotonic()
        facts = cached["facts"] if cached else older["facts"] if reuse else (
            accounts.facts_from_latest_accounts(number, api_key) if checked and turnover_check else None)
        with spent_lock:
            spent["accounts"] += time.monotonic() - t0
            spent["accounts_read" if not (cached or reuse) and checked else "accounts_cached"] += 1
        if facts:
            accounts.check_turnover(facts)   # cached facts too, read before the checks existed
            accounts.check_fx(facts)
        turnover = ({"turnover": facts["turnover"], "period_end": facts["period_end"]}
                    if facts and facts["turnover"] is not None else None)
        read_at = (cached or {}).get("facts_read_at") if cached else older.get("facts_read_at") if reuse else now
        version = {"facts_version": accounts.FACTS_VERSION, "facts_read_at": read_at or now}
        if turnover is not None and turnover["turnover"] < min_turnover \
                and not fx_sized(turnover["turnover"], facts, trade, fx_size_min):
            if not cached:
                register_cache.store(number, made_up, {"facts": facts, **version})
            return "under_min", None

        def group_for(owners_list: list[dict]) -> Optional[dict]:
            """The UK parent's accounts (sourcer/group.py): from the cache entry, else read now (cached per parent)."""
            if cached is not None and "group" in cached:
                return cached["group"]
            own = (facts or {}).get("turnover")
            return groups.parent_accounts(owners_list, api_key, own) if checked and turnover_check else None

        early_owners = None
        group = None
        if turnover is None and company["accounts_category"] not in LIKELY_CATEGORIES and not trade:
            # an audit-exempt subsidiary with no filed turnover or customs record: in only when its group's accounts
            # put it in the band (the parent's consolidated turnover)
            if cached is not None and "group" in cached:
                group = cached["group"]
            elif checked and turnover_check:
                early_owners = (cached or {}).get("owners") or companies_house.get_owners(number, api_key, with_ceased=True)
                group = group_for([o for o in early_owners if not o.get("ceased_on")])
            if not group or group["turnover"] < min_turnover:
                if not cached and checked and turnover_check:
                    register_cache.store(number, made_up, {"facts": facts, "group": group, **version})
                return "unconfirmed", None
        if cached and "officers" in cached:
            register = {k: cached[k] for k in ("officers", "owners", "charges")}
            register["former_fd"] = cached.get("former_fd", [])   # saved before former FDs were kept: none
            if "group" in cached:
                group = cached["group"]
            elif checked and turnover_check:   # cached before parents were read
                group = groups.parent_accounts([o for o in register["owners"] if not o.get("ceased_on")], api_key,
                                               (facts or {}).get("turnover"))
        else:
            t0 = time.monotonic()
            officers, former_fd = companies_house.get_officers_and_former(number, api_key) if checked else ([], [])
            register = {
                "officers": officers, "former_fd": former_fd,
                "owners": early_owners if early_owners is not None else (
                    companies_house.get_owners(number, api_key, with_ceased=True) if checked else []),
                "charges": companies_house.get_charges(number, api_key) if checked else [],
            }
            with spent_lock:
                spent["register"] += time.monotonic() - t0
                spent["register_read"] += 1
            if group is None and checked and turnover_check:
                group = group_for([o for o in register["owners"] if not o.get("ceased_on")])
            if checked and turnover_check:
                register_cache.store(number, made_up, {"facts": facts, **register, "group": group, **version})
        return "", {"niche": niche, "company": company, "trade": trade, "checked": checked, "facts": facts,
                    "turnover": turnover, "group": group, **register}

    # Several companies at once: Companies House calls stay spaced by the shared throttle, while
    # document downloads and PDF/OCR work for one company overlap with calls for the others.
    items = list(enumerate(queue))
    to_check = [i for i in items if i[0] in checked_positions]
    with ThreadPoolExecutor(max_workers=CH_WORKERS) as pool:
        by_position: dict[int, tuple] = {}
        for done, (item, result) in enumerate(zip(to_check, pool.map(gather, to_check)), 1):
            by_position[item[0]] = result
            if done < len(to_check) and done % 50 == 0:
                read, regs = spent["accounts_read"], spent["register_read"]
                print(f"  …checked {done:,} of {len(to_check):,} in {(time.monotonic() - started) / 60:.0f} min"
                      f" | accounts read {read} ({spent['accounts'] / max(read, 1):.0f}s each), cached"
                      f" {spent['accounts_cached']} | parents read {groups.stats['read']}"
                      f" | OCR {pdf.stats['pages']} pages ({pdf.stats['fx_pages']} for FX, {pdf.stats['pl_pages']} for turnover,"
                      f" {pdf.stats['notes_pages']} for the currency notes),"
                      f" {pdf.stats['seconds'] / max(pdf.stats['pages'], 1):.1f}s a page | register read {regs}"
                      f" ({spent['register'] / max(regs, 1):.0f}s each)", flush=True)
        # the rest aren't checked (no calls): in queue order with the checked ones
        gathered = [by_position[i[0]] if i[0] in by_position else gather(i) for i in items]
    if os.path.exists(PARTIAL_FILE):
        os.remove(PARTIAL_FILE)
    if stats_left := sum(1 for skip, _ in gathered if skip == "time_budget"):
        with open(PARTIAL_FILE, "w") as f:
            f.write(f"{stats_left}\n")
        print(f"  Time budget ({FINDER_BUDGET_MIN:.0f} min) used: {stats_left:,} companies left for the next run"
              f" (their lookups so far are cached); this list is partial", flush=True)
    for skip, g in gathered:
        if skip:
            stats[skip] += 1
            continue
        niche, company, trade, checked, facts, turnover = (g["niche"], g["company"], g["trade"], g["checked"],
                                                          g["facts"], g["turnover"])
        officers, owners, charges, number = g["officers"], g["owners"], g["charges"], company["company_number"]
        bank = (banks.relationships(companies_house.outstanding(charges), (facts or {}).get("bankers", []), own_bank)
                if checked else None)
        need_site = False
        if checked and websites:
            # The company's own site unless the register or accounts already name the finance director (a
            # controller or manager there may report to an FD the team page names).
            known = people.choose_finance_contact(officers, (facts or {}).get("finance_people", []), [],
                                                  (facts or {}).get("signatory", ""))
            need_site = not (known and known["source"].startswith(("Companies House", "filed accounts"))
                             and people.is_finance_director(known["role"]))
        pending.append({"args": (niche, company, turnover, officers, checked and turnover_check),
                        "kwargs": dict(trade=trade, months_loaded=months_loaded, facts=facts, owners=owners, bank=bank,
                                       former_fd=g.get("former_fd", []), group=g.get("group"),
                                       checked=checked, trade_model=trade_model, band=band, charges=charges,
                                       today=today, own_bank_name=own_bank),
                        "need_site": need_site})
        parent = group_parent([o for o in owners if not o.get("ceased_on")])
        if parent[0]:
            parents[number] = parent

    # Company websites, several at once (each is a different site), after the rate-limited CH loop.
    # addresses to try before guessing from the name: those printed in the accounts, then the company's own site in
    # its earlier search results (cached; no search made here)
    wanted = [(p["args"][1]["company_number"], p["args"][1]["company_name"],
               list(dict.fromkeys([*(p["kwargs"]["facts"] or {}).get("web_addresses", []),
                                   *profiles.own_sites_in_cache(p["args"][1]["company_name"])])))
              for p in pending if p["need_site"]]
    if wanted:
        print(f"  Reading {len(wanted):,} company websites (no finance director named in the register or accounts)…",
              flush=True)
    # websites read in the last LOOKUP_CACHE_DAYS (7) come from the cache: they rarely change, and reading ~800 a day
    # took ~20 minutes of each run
    def look_up_sites(todo: list[tuple]) -> dict:
        got = website.look_up_many(todo)
        return {item[0]: {**got[item[0]], "tried": list(item[2])} for item in todo}   # the addresses it was given

    # a cached "no website" is looked up again when there's an address it wasn't given (a new search result)
    sites, stats["site_cached"] = register_cache.cached_many(
        "website", wanted, look_up_sites,
        stale=lambda item, cached: not cached.get("website") and bool(set(item[2]) - set(cached.get("tried", []))))
    stats["site_hinted"] = sum(1 for item in wanted if item[2])
    stats["site_tried"], stats["site_found"] = len(wanted), sum(bool(s["website"]) for s in sites.values())
    # Finance appointments in the news, for companies whose finance contact still isn't confirmed.
    unconfirmed = []
    filed = {p["args"][1]["company_number"]: registry_people_for(
                 in_registries.get(registries.company_number(p["args"][1]["company_number"]), []), today)
             for p in pending if p["kwargs"]["checked"]}
    for p in pending:
        number = p["args"][1]["company_number"]
        known = finance_contact(p["args"][3], p["kwargs"]["facts"] or {}, sites.get(number), registry_people=filed.get(number))
        if news_check and p["kwargs"]["checked"] and (not known or known["confidence"] != people.CONFIRMED):
            unconfirmed.append((number, p["args"][1]["company_name"]))
    if unconfirmed:
        print(f"  Checking the news for {len(unconfirmed):,} finance appointments…", flush=True)
    in_news, stats["news_cached"] = register_cache.cached_many(
        "news", unconfirmed, lambda todo: news.appointments_many(todo, today=today))
    stats["news_tried"], stats["news_found"] = len(unconfirmed), sum(bool(v) for v in in_news.values())
    # Is a secretary or signatory pick a group-wide officer or a professional secretary? One call each.
    appointments: dict[str, dict] = {}
    for p in pending:
        number, company = p["args"][1]["company_number"], p["args"][1]
        known = finance_contact(p["args"][3], p["kwargs"]["facts"] or {}, sites.get(number), in_news.get(number),
                                filed.get(number))
        officer = next((o for o in p["args"][3] if known and people.same_person(o["name"], known["name"])), None)
        if contacts and api_key and officer and known["confidence"] in (people.LIKELY, people.GUESS):
            related = companies_house.name_words(company["company_name"]) | companies_house.name_words(
                parents.get(number, ("", ""))[1])
            found = companies_house.officer_appointments(officer.get("appointments_url", ""), api_key, related)
            if found:
                appointments[number] = found
    rows: list[dict] = []
    for p in pending:
        number = p["args"][1]["company_number"]
        row = company_row(*p["args"], **p["kwargs"], site=sites.get(number), news_people=in_news.get(number),
                          registry_people=filed.get(number), appointments=appointments.get(number))
        rows.append(row)
        turnover, trade, checked = p["args"][2], p["kwargs"]["trade"], p["kwargs"]["checked"]
        stats["confirmed" if turnover else "by_category" if checked else "unchecked"] += 1
        stats["in_registry"] += bool(filed.get(number))
        if row["finance_contact"]:
            stats["fc " + row["finance_contact_source"].split(":")[0].split(" — ")[0].split(" (")[0]] += 1
            stats["confidence " + row["finance_contact_confidence"]] += 1
        stats["family"] += bool(row["family_run"])
        stats["customs"] += bool(trade)
        stats["wallet"] += bool(row["fx_wallet_high_gbp"])
        stats["currency"] += bool(row["import_currencies"] or row["export_currencies"])
        stats["bank"] += bool(row["main_bank"])
        stats["triggered"] += bool(row["triggers"])
        stats["recent_fx_loss"] += bool(row["recent_fx_loss"])
        stats["pe_backed"] += bool(row["pe_backed"])
        stats["planning_now"] += bool(row["planning_window_now"])
        stats["own_bank"] += bool(row["own_bank_client"])
        stats[row["section"]] += 1

    stats["groups"] = add_group_rollup(rows, parents)
    section_order = {label: i for i, label in enumerate(sections(*band))}
    # What the company's own filings prove about its FX (fx_notes.FILED_FX_POINTS) counts on top of the FX evidence;
    # triggers lift a company a little (10 each, up to 20), a recent FX loss by RECENT_FX_LOSS["lift"]; FX probably
    # run from an overseas parent lowers it by ABROAD_RULES["points"];
    # when-to-call never does.
    rows.sort(key=lambda r: (
        section_order[r["section"]],
        -(int(r["fx_evidence_score"]) + (int(r["untapped_score"]) if r["untapped_score"] != "" else 0)
          + int(r.get("filed_fx_score") or 0)
          + 10 * min(len(r["triggers"].split(" | ")) if r["triggers"] else 0, 2)
          + (RECENT_FX_LOSS["lift"] if r.get("recent_fx_loss") else 0)
          - (hooks.ABROAD_RULES["points"] if r.get("run_from_abroad") else 0)),
        -float(r["fx_wallet_high_gbp"] or 0),
        r["company_name"].lower(),
    ))
    print_summary(rows, stats, min_turnover, band, own_bank)
    return rows


def fx_summary(rows: list[dict]) -> list[str]:
    """How often each FX fact turned up in the companies checked in full: what to improve next."""
    checked = [r for r in rows if excel.is_checked(r)]
    n = len(checked)
    if not n:
        return []
    count = lambda test: sum(1 for r in checked if test(r))   # noqa: E731
    today = Counter(r["fx_today"].split(":")[0] for r in checked if r.get("fx_today"))
    source = Counter(r.get("currency_source") or "none" for r in checked)
    fx = [r for r in checked if r.get("fx_gain_loss_gbp")]
    big = sum(1 for r in fx if abs(float(r["fx_gain_loss_gbp"])) >= hooks.HOOK_RULES["fx_gain_loss_min_gbp"])
    scores = [int(r.get("filed_fx_score") or 0) for r in checked]
    return [
        f"  FX in the filings, of {n:,} checked: forward contracts with a size {count(lambda r: r.get('fx_forwards')):,} | "
        f"how they handle FX " + (", ".join(f"{k} {v:,}" for k, v in today.most_common()) or "0") + " | "
        f"currencies named {count(lambda r: r.get('currencies_in_accounts')):,} | "
        f"turnover by region {count(lambda r: r.get('turnover_regions')):,} | "
        f"foreign-currency balances {count(lambda r: r.get('fx_balances')):,} | "
        f"sensitivity {count(lambda r: r.get('fx_sensitivity')):,} | FX gain/loss {len(fx):,} (£50k+ {big:,})",
        "  Main currency from: " + ", ".join(f"{k} {v:,}" for k, v in source.most_common())
        + f" | dollar-priced goods counted as USD {count(lambda r: 'counted as USD' in r.get('currency_evidence', '')):,}",
        f"  Group accounts: {count(lambda r: r.get('group_parent_accounts')):,} with a UK parent's accounts, "
        f"{count(lambda r: r.get('group_fx')):,} of them with the group's FX, "
        f"{count(lambda r: r.get('turnover_basis') == 'group' and r.get('group_parent_accounts')):,} sized by their group "
        f"| parents read this run {groups.stats['read']:,} (cached {groups.stats['cached']:,}, "
        f"left for the next run {groups.stats['skipped']:,}) | currency-notes OCR {pdf.stats['notes_pages']:,} pages",
        f"  Filed FX score: 50+ {sum(s >= 50 for s in scores):,}, 1-49 {sum(0 < s < 50 for s in scores):,}, "
        f"none {sum(s == 0 for s in scores):,}",
    ]


def print_summary(rows: list[dict], stats: Counter, min_turnover: int,
                  band: tuple[int, int] = (DEFAULT_BAND_MIN, DEFAULT_BAND_MAX), own_bank: str = "") -> None:
    print("\n" + "=" * 60)
    print(f"Done — {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}")
    print(f"Companies: {len(rows):,} — " + ", ".join(f"{stats[label]:,} {label}" for label in sections(*band)))
    print(f"  With HMRC customs evidence: {stats['customs']:,} | currency mix: {stats['currency']:,} | "
          f"FX wallet estimate: {stats['wallet']:,}")
    print(f"  Bank identified: {stats['bank']:,}"
          + (f" | already banks with {own_bank}: {stats['own_bank']:,}" if own_bank else ""))
    print(f"  With a trigger (new owner, refinancing, new director): {stats['triggered']:,} | "
          f"investor-backed: {stats['pe_backed']:,} | in year-end planning window now: {stats['planning_now']:,} | "
          f"groups with 2+ companies listed: {stats['groups']:,} | "
          f"FX loss in accounts filed in the last {RECENT_FX_LOSS['days']} days: {stats['recent_fx_loss']:,} "
          f"(+{RECENT_FX_LOSS['lift']} to rank)")
    print(f"  FX evidence High: {sum(r['fx_evidence_level'] == 'High' for r in rows):,} | "
          f"Medium: {sum(r['fx_evidence_level'] == 'Medium' for r in rows):,}")
    print(f"  Untapped High: {sum(r['untapped_level'] == 'High' for r in rows):,} | family-run: {stats['family']:,}")
    for line in fx_summary(rows):
        print(line)
    print(f"  Turnover confirmed from filed accounts: {stats['confirmed']:,}; "
          f"checked, turnover not filed: {stats['by_category']:,}")
    if stats["unchecked"]:
        print(f"  Not checked (beyond --max-enrich or no API key): {stats['unchecked']:,}")
    by_source = {k[3:]: v for k, v in stats.items() if k.startswith("fc ")}
    print(f"  Finance contact named: {sum(by_source.values()):,} — "
          + (", ".join(f"{k}: {v:,}" for k, v in sorted(by_source.items(), key=lambda kv: -kv[1])) or "none"))
    print(f"  Finance contact confidence — Verified: {stats['confidence Verified']:,}, "
          f"Confirmed: {stats['confidence Confirmed']:,}, "
          f"Likely: {stats['confidence Likely']:,} | no one named (ask for the FD): "
          f"{sum(1 for r in rows if r['untapped_reasons'] != 'not checked' and not r['finance_contact']):,}, "
          f"of them with research clues (secretary / signatory / weak pick): "
          f"{sum(1 for r in rows if not r['finance_contact'] and r['finance_contact_clues']):,}")
    print(f"  Company websites tried: {stats['site_tried']:,} ({stats['site_cached']:,} from the last week, "
          f"{stats['site_hinted']:,} with an address from the accounts or earlier search results), "
          f"confirmed: {stats['site_found']:,} | "
          f"news checked: {stats['news_tried']:,} ({stats['news_cached']:,} from the last week), "
          f"with a finance appointment: {stats['news_found']:,} | "
          f"in a gender pay gap / modern slavery filing: {stats['in_registry']:,}")
    print(f"  Dropped — filed turnover under £{min_turnover / 1e6:,.0f}m: {stats['under_min']:,}; "
          f"subsidiaries with nothing to confirm them: {stats['unconfirmed']:,}")
    small = [r for r in rows if r.get("turnover_gbp") and float(r["turnover_gbp"]) < min_turnover]
    print(f"  Kept under £{min_turnover / 1e6:,.0f}m turnover on their FX (estimated £{FX_SIZE_MIN / 1e6:g}m+ a year, "
          f"from £{FX_SIZE_FLOOR / 1e6:g}m turnover): {len(small):,}")
    print("=" * 60)


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def niche_summaries(path: str = DEFAULT_NICHES_FILE) -> list[dict]:
    """id / name / currency pairs for each FX niche."""
    return [
        {"id": n["id"], "name": n["name"], "currency_pairs": n.get("currency_pairs", [])}
        for n in load_niches(path)
    ]


def print_niches(path: str) -> None:
    for niche in niche_summaries(path):
        pairs = "|".join(niche["currency_pairs"])
        print(f"{niche['id']:<45} {pairs:<24} {niche['name']}")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="FX lead sourcer: UK companies with foreign-currency flows, their likely currencies, FX wallet and bank.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    parser.add_argument("--niches", metavar="ID[,ID...]", help="Only these niche ids (default: every niche — see --list-niches)")
    parser.add_argument("--list-niches", action="store_true", help="Print the FX niche ids and exit")
    parser.add_argument("--source", choices=("bulk", "api"), default="bulk",
                        help="bulk: Companies House bulk file, every company (default). api: search API sample, no download")
    parser.add_argument("--bulk-file", metavar="ZIP", help="Use this BasicCompanyDataAsOneFile zip instead of downloading it")
    parser.add_argument("--max-per-sic", type=int, metavar="N", help=f"api source: companies per SIC code (default: {DEFAULT_MAX_PER_SIC})")
    parser.add_argument("--min-turnover", type=int, metavar="GBP",
                        help="Drop companies whose filed turnover is under this (default: the band's lower end)")
    parser.add_argument("--band-min", type=int, default=DEFAULT_BAND_MIN, metavar="GBP",
                        help=f"Core turnover band, lower end (default: {DEFAULT_BAND_MIN:,})")
    parser.add_argument("--band-max", type=int, default=DEFAULT_BAND_MAX, metavar="GBP",
                        help=f"Core turnover band, upper end (default: {DEFAULT_BAND_MAX:,})")
    parser.add_argument("--own-bank", default="", metavar="NAME",
                        help="Your bank's name (e.g. Barclays): its existing clients are flagged as cross-sell, not new (or env OWN_BANK)")
    parser.add_argument("--no-websites", action="store_true",
                        help="Don't read company websites (otherwise read only when no finance person is named elsewhere)")
    parser.add_argument("--no-news", action="store_true",
                        help="Don't check the news for finance appointments")
    parser.add_argument("--no-registries", action="store_true",
                        help="Don't load the gender pay gap and modern slavery registries")
    parser.add_argument("--no-contacts", action="store_true",
                        help="Discovery only: no finance-contact hunt (implies --no-websites --no-news --no-registries and no "
                             "officer-appointment calls) — Cognism finds the people (Zac, 14 Nov 2026)")
    parser.add_argument("--no-turnover-check", action="store_true", help="Don't read filed accounts; go on accounts category alone (fewer API calls)")
    parser.add_argument("--hmrc-months", type=int, default=DEFAULT_HMRC_MONTHS, metavar="N",
                        help=f"Months of HMRC importer/exporter records to load, 0 to skip (default: {DEFAULT_HMRC_MONTHS})")
    parser.add_argument("--min-trade-months", type=int, default=DEFAULT_MIN_TRADE_MONTHS, metavar="N",
                        help=f"Small-accounts companies need customs records in this many months (default: {DEFAULT_MIN_TRADE_MONTHS})")
    parser.add_argument("--max-enrich", type=int, metavar="N", help="Check turnover and directors for at most N companies; the rest ship unchecked")
    parser.add_argument("--output", default=DEFAULT_OUTPUT, metavar="FILE", help=f"Output path: .xlsx for an Excel workbook, .csv for CSV (default: {DEFAULT_OUTPUT})")
    parser.add_argument("--niches-file", default=DEFAULT_NICHES_FILE, metavar="FILE")
    parser.add_argument("--priority-file", metavar="JSON",
                        help="The FX filings list (filings-store.mjs get): its strongest finds are checked first")
    return parser.parse_args()


def main() -> None:
    args = parse_args()

    try:
        if args.list_niches:
            print_niches(args.niches_file)
            return
        rows = run_pipeline(
            niche_ids=parse_niche_ids(args.niches),
            niches_path=args.niches_file,
            source=args.source,
            bulk_file=args.bulk_file,
            max_per_sic=args.max_per_sic,
            min_turnover=parse_positive_int(args.min_turnover, "min_turnover") or args.band_min,
            band_min=parse_positive_int(args.band_min, "band_min"),
            band_max=parse_positive_int(args.band_max, "band_max"),
            own_bank=args.own_bank,
            websites=not (args.no_websites or args.no_contacts),
            news_check=not (args.no_news or args.no_contacts),
            registry_check=not (args.no_registries or args.no_contacts),
            contacts=not args.no_contacts,
            turnover_check=not args.no_turnover_check,
            max_enrich=args.max_enrich,
            hmrc_months=max(args.hmrc_months, 0),
            min_trade_months=max(args.min_trade_months, 1),
            priority=priority_from_filings(args.priority_file) if args.priority_file else None,
        )
    except (ValueError, FileNotFoundError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        sys.exit(1)

    write_output(rows, args.output, (args.band_min, args.band_max))
    print(f"Output: {args.output}")


if __name__ == "__main__":
    main()
