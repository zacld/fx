#!/usr/bin/env python3
"""
tools/psc_deals.py — the last WINDOW_DAYS of company purchases from Companies House's free ownership snapshot
(sourcer/owners.py): bought by private equity, sold to an employee ownership trust, bought by an overseas group, and
UK companies buying subsidiaries (the buyer is the lead). Kept when the company is active, big enough to file full /
medium / group accounts (or already on the lists) and shows an FX sign — on the Accounts or FX filings lists, a regular
importer / exporter in HMRC's records (--traders, from tools/niche_hits.py), an FX niche, or a buyer abroad.

    python3 tools/psc_deals.py --tracked tracked.json --traders traders.json --out deals.json [--bulk BasicCompanyData.zip]

Saved as the store's "deals" (the Accounts page's New money tab, the lead score, the finder's discoveries). Counts and
company names only in the log.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from collections import Counter
from datetime import date, datetime, timedelta, timezone

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

from sourcer import bulk, niches as niche_rules, owners  # noqa: E402

SIZED = set(niche_rules.SIZED)
STATS: dict = {}   # measured niches (--niche-stats), to leave out niches measured as poor
CACHE = os.path.join(os.path.expanduser("~"), ".cache", "fx-lead-sourcer", "psc")


def _load(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


REORG_SAME_DAY = 4       # companies one buyer takes on the same day: a group reorganisation
NEW_COMPANY_DAYS = 180   # a target incorporated this close to the deal was set up, not bought (a new SPV)


def newly_formed(deal: dict, registry: dict) -> bool:
    """The company bought (the target) is a new company the buyer set up — not on the register's monthly file yet, or
    incorporated within NEW_COMPANY_DAYS of the deal."""
    target = deal["other_number"] if deal["kind"] == "acquired" else deal["company_number"]
    rec = registry.get(target)
    if not rec:
        return True
    inc = rec.get("incorporated") or ""
    if not inc or not deal.get("date"):
        return False
    return inc >= (date.fromisoformat(deal["date"][:10]) - timedelta(days=NEW_COMPANY_DAYS)).isoformat()


_SHELL_NAME = re.compile(r"\b(?:MANAGEMENT COMPANY|RESIDENTS|RTM COMPANY|FREEHOLD|NOMINEES?)\b", re.I)


def shell_target(deal: dict, registry: dict) -> bool:
    """A buyer's "purchase" that isn't a business: a dormant company, or an estate / residents' management, right-to-
    manage, freehold or nominee company (a housebuilder handing over an estate's management company)."""
    if deal["kind"] != "acquired":
        return False
    rec = registry.get(deal["other_number"]) or {}
    return "DORMANT" in (rec.get("category") or "").upper() or bool(_SHELL_NAME.search(deal.get("other_party") or ""))


def fx_signs(deal: dict, record: dict, tracked: dict, traders: dict, niches: list[dict], catch_all: set) -> list[str]:
    n = deal["company_number"]
    signs = []
    if n in tracked:
        signs.append("on your lists")
    months = traders.get(n)
    if months:
        signs.append(f"imports/exports in {months} of the last 12 months (HMRC)")
    niche = niche_rules.sector_niche(record.get("sic_codes") or [], niches, catch_all, record.get("name") or deal.get("company_name", ""))
    if niche and not niche_rules.dropped(niche["id"], STATS):   # a niche the finder skips (property…) is no FX sign
        signs.append(f"FX niche: {niche['name']}")
    if deal["kind"] == "overseas_buyer":
        signs.append(f"owner abroad ({deal['other_country']})")
    return signs


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--tracked", default="tracked.json")
    p.add_argument("--traders", default="traders.json")
    p.add_argument("--niches", default=os.path.join(os.path.dirname(__file__), "..", "config", "fx_niches.json"))
    p.add_argument("--bulk", default="")
    p.add_argument("--zip", default="", help="a downloaded snapshot (else the latest is fetched)")
    p.add_argument("--window", type=int, default=owners.WINDOW_DAYS)
    p.add_argument("--out", default="deals.json")
    p.add_argument("--niche-stats", default="niche_stats.json")
    p.add_argument("--structure-out", default="", help="each tracked company's corporate structure (owners.structure_of): "
                   "UK parents up to the top, owners abroad, subsidiaries, sister companies — with names, status and size")
    p.add_argument("--groups-out", default="", help="each tracked company's top UK parent (owners.group_of) and, for a holding "
                   "company, what its trading subsidiaries do (owners.group_activity)")
    args = p.parse_args()

    STATS.update(niche_rules.load_stats(args.niche_stats))
    tracked = _load(args.tracked, {}) or {}
    traders = _load(args.traders, {}) or {}
    niches = (_load(args.niches, {}) or {}).get("niches") or []
    catch_all = niche_rules.catch_all_codes(niches)
    zip_path = args.zip or owners.download(owners.snapshot_url(), CACHE)
    print(f"PSC snapshot: {os.path.basename(zip_path)} ({os.path.getsize(zip_path) / 1e9:.1f} GB)")
    parents: dict = {}
    owner_names: dict = {}
    changes = owners.recent_changes(owners.tee_parents(owners.corporate_records(zip_path), parents, owner_names),
                                    window_days=args.window)
    groups = {n: owners.group_of(n, parents, owner_names) for n in tracked}
    for n, g in groups.items():   # private-equity backed: a PE house, fund or buyout vehicle anywhere up the chain
        found = owners.pe_owner(n, parents)
        if found:
            g["pe"] = found
    all_groups = groups
    groups = {n: g for n, g in groups.items() if g["hops"] or g["abroad"] or g.get("pe")}
    # what holding companies' groups trade: every tracked company's subsidiaries, read down the same register
    children = owners.children_index(parents) if args.groups_out else {}
    subs_of = {n: owners.descendants(n, children) for n in tracked if n in children}
    # the corporate structure of every tracked company that has one (owners.structure_of): chain up, owners abroad,
    # subsidiaries, sister companies — saved in shards for the company page's structure tree
    structures = {}
    if args.structure_out:
        children = children or owners.children_index(parents)
        for n in tracked:
            st = owners.structure_of(n, parents, children, owner_names)
            if st["up"] or st["abroad"] or st["subs"] or st["sisters"]:
                structures[n] = st
    print(f"Companies with a new corporate owner in the last {args.window} days: {len(changes):,}")

    # Names, status, size and sector codes of every company involved (targets and UK buyers), one bulk-file pass
    numbers = set(changes) | {g["top"] for g in groups.values() if g["hops"]}
    numbers |= set(subs_of) | {d for ds in subs_of.values() for d in ds}
    for st in structures.values():
        numbers |= {u[0] for u in st["up"]} | {x[0] for x in st["subs"]} | set(st["sisters"])
    for c in changes.values():
        for d in c["new"]:
            n = owners.ch_number((d.get("identification") or {}).get("registration_number") or "")
            if n:
                numbers.add(n)
    registry: dict = {}
    bulk.scan(args.bulk or bulk.download(), set(), set(), numbers=numbers, registry=registry)
    names = {n: r.get("name", "") for n, r in registry.items()}
    if args.groups_out:
        def niche_for(codes):
            n = niche_rules.sector_niche(codes, niches, catch_all)
            return n["name"] if n and not niche_rules.dropped(n["id"], STATS) else ""
        relabelled = []
        for n, subs in subs_of.items():
            act = owners.group_activity((registry.get(n) or {}).get("sic_codes") or [], subs, registry, SIZED, niche_for)
            if act:
                groups.setdefault(n, all_groups[n])["activity"] = act
                relabelled.append((n, act))
        for g in groups.values():
            g["top_name"] = names.get(g["top"]) or g["top_name"]
        with open(args.groups_out, "w", encoding="utf-8") as f:
            json.dump({"made_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "groups": groups}, f)
        by_top = Counter(g["top"] for g in groups.values() if g["hops"])
        print(f"Groups: {sum(1 for g in groups.values() if g['hops']):,} of {len(tracked):,} tracked companies have a UK "
              f"parent ({len(by_top):,} groups); {sum(1 for g in groups.values() if g['abroad']):,} owned from abroad at the top; "
              f"groups with 2+ tracked companies: {sum(1 for k in by_top.values() if k > 1):,}; private-equity backed "
              f"(a PE house, fund or buyout vehicle up the chain): {sum(1 for g in groups.values() if g.get('pe')):,}")
        print(f"Holding companies read through to their trading subsidiaries: {len(relabelled):,} of {len(subs_of):,} tracked "
              f"companies with subsidiaries (named a niche: {sum(1 for _, a in relabelled if a['niche']):,})")
        for n, a in relabelled[:12]:
            print(f"  {names.get(n, n)[:45]:<45} trades as {', '.join(a['sic'])} via {a['subs']} subsidiar{'y' if a['subs'] == 1 else 'ies'}"
                  f"{' — ' + a['niche'] if a['niche'] else ''}")
        for top, k in by_top.most_common(10):
            if k > 1:
                print(f"  {k:3}  {names.get(top) or next(g['top_name'] for g in groups.values() if g['top'] == top)}")
    if args.structure_out:
        def node(n):
            rec = registry.get(n) or {}
            return [rec.get("name") or names.get(n, ""), (rec.get("status") or "").lower(), rec.get("category") or "",
                    ((rec.get("sic_codes") or [""])[0])]
        everyone = {x for st in structures.values() for x in [u[0] for u in st["up"]] + [s_[0] for s_ in st["subs"]] + st["sisters"]}
        with open(args.structure_out, "w", encoding="utf-8") as f:
            json.dump({"made_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "companies": structures,
                       "nodes": {n: node(n) for n in everyone}}, f, separators=(",", ":"))
        print(f"Corporate structures: {len(structures):,} of {len(tracked):,} tracked companies — with UK parents "
              f"{sum(1 for st in structures.values() if st['up']):,}, owners abroad {sum(1 for st in structures.values() if st['abroad']):,}, "
              f"subsidiaries {sum(1 for st in structures.values() if st['subs']):,}, sister companies "
              f"{sum(1 for st in structures.values() if st['sisters']):,}; {len(everyone):,} companies named "
              f"({os.path.getsize(args.structure_out) / 1e6:.1f} MB)")
    found = owners.deals(changes, names)
    # A buyer taking REORG_SAME_DAY+ companies on one day is a new holding company put over a group — a reorganisation,
    # not purchases (one GB Global Management "bought" 20 of its own group on 4 Nov 2026)
    per_day = Counter((d["company_number"], d["date"]) for d in found if d["kind"] == "acquired")
    reorg = sum(1 for d in found if d["kind"] == "acquired" and per_day[(d["company_number"], d["date"])] >= REORG_SAME_DAY)
    found = [d for d in found if not (d["kind"] == "acquired" and per_day[(d["company_number"], d["date"])] >= REORG_SAME_DAY)]
    kept, why_out = [], Counter()
    for d in found:
        rec = registry.get(d["company_number"])
        if not rec or rec.get("status", "").lower() != "active":
            why_out["not active"] += 1
            continue
        if newly_formed(d, registry):
            why_out["a new company set up, not bought"] += 1
            continue
        if shell_target(d, registry):
            why_out["bought a dormant or management company"] += 1
            continue
        if rec.get("category") not in SIZED and d["company_number"] not in tracked:
            why_out["too small to file full / medium / group accounts"] += 1
            continue
        signs = fx_signs(d, rec, tracked, traders, niches, catch_all)
        if not signs:
            why_out["no FX sign"] += 1
            continue
        d.update(company_name=d["company_name"] or rec.get("name", ""), tracked=d["company_number"] in tracked,
                 fx_signs=signs, sic=rec.get("sic_codes") or [], accounts_category=rec.get("category", ""))
        kept.append(d)
    kept.sort(key=lambda d: d["date"], reverse=True)
    made = datetime.now(timezone.utc).isoformat(timespec="seconds")
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump({"made_at": made, "window_days": args.window, "count": len(kept), "items": kept}, f)
    kinds = Counter(d["kind"] for d in found)
    kept_kinds = Counter(d["kind"] for d in kept)
    print(f"Group reorganisations left out (a buyer taking {REORG_SAME_DAY}+ companies on one day): {reorg:,}")
    print(f"Deals found: {dict(kinds)}; kept (active, an FX sign): {dict(kept_kinds)}; left out: {dict(why_out)}")
    print(f"On your lists: {sum(d['tracked'] for d in kept)}")
    for d in kept[:25]:
        print(f"  {d['date']}  {d['kind']:<15} {d['company_name'][:45]:<45} — {d['detail'][:90]} [{'; '.join(d['fx_signs'])[:80]}]")


if __name__ == "__main__":
    main()
