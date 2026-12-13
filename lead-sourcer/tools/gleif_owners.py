"""
tools/gleif_owners.py — who owns each tracked company, from the Global LEI register's free daily files (sourcer/gleif.py).

  python3 tools/gleif_owners.py --tracked tracked.json --out gleif.json [--finds lei_finds.json] [--seeds seed_groups.json] [--cache DIR]

--finds: also the UK companies not tracked yet that hold an active LEI and are owned from abroad (a company needs an LEI
to trade FX forwards), as the finder's discoveries (main.py LEI_FINDS_FILE), current LEIs first. --seeds: the groups to
find sister companies of ({numbers, names}: apps/web/scripts/seed-groups.mjs — his good leads and the run-from-UK
matches, owned abroad): their other UK companies come first, at the finder's highest LEI score.

Prints counts and the columns it found (company names only — no people; the repo is public).
"""

import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sourcer import gleif  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--tracked", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--finds", default="")
    ap.add_argument("--seeds", default="")
    ap.add_argument("--cache", default=os.path.expanduser("~/.cache/fx-lead-sourcer/gleif"))
    ap.add_argument("--groups", default="", help="groups.json (psc_deals --groups-out): owners abroad to find by name, for the parent check")
    a = ap.parse_args()
    tracked = set(json.load(open(a.tracked)))
    try:
        paths = gleif.download(a.cache)
        seeds = {}
        if a.seeds:
            try:
                seeds = json.load(open(a.seeds)) or {}
            except (OSError, ValueError):
                seeds = {}
        abroad = {}
        if a.groups:
            try:
                abroad = {n: g.get("abroad") for n, g in ((json.load(open(a.groups)) or {}).get("groups") or {}).items() if isinstance(g, dict) and g.get("abroad")}
            except (OSError, ValueError):
                abroad = {}
        out, finds = gleif.owners_and_finds(paths, tracked, gleif.FINDS_MAX if a.finds else 0, seeds=seeds, abroad=abroad)
        checked = [v for v in out.values() if v.get("group_size")]
        print(f"Parent check: {len(checked):,} companies with their group's size from the LEI register "
              f"({sum(1 for v in out.values() if v.get('parent_found_by') == 'name'):,} parents found by name); top owned by "
              f"individuals {sum(1 for v in checked if v.get('top_owner') == 'individuals'):,}, no controlling owner "
              f"{sum(1 for v in checked if v.get('top_owner') == 'no controlling owner'):,}")
    except Exception as e:  # noqa: BLE001 — GLEIF's site refusing a download (403, 17 Nov 2026) skips this one source
        print(f"GLEIF: the LEI files couldn't be read today ({e}) — this source is skipped")
        gleif.save({}, a.out)
        return   # no finds file: the store keeps the last one
    gleif.save(out, a.out)
    if a.finds:
        from datetime import date
        with open(a.finds, "w") as f:
            json.dump(gleif.discoveries(finds, date.today().isoformat()), f)
        current = sum(1 for x in finds if x["lei_status"] == "ISSUED")
        print(f"GLEIF finds: {len(finds):,} UK companies not tracked yet, owned from abroad, holding an LEI "
              f"({current:,} current, {len(finds) - current:,} lapsed) — for the finder")
        if a.seeds:
            print(f"GLEIF sister companies: {sum(1 for x in finds if x.get('sibling')):,} of the same groups as "
                  f"{len(seeds.get('numbers') or []):,} leads ({len(seeds.get('names') or []):,} owner names) — first in line")
    with_parent = sum(1 for v in out.values() if v["ultimate"] or v["direct"])
    foreign = sum(1 for v in out.values() if v["uk"] is False)
    people = sum(1 for v in out.values() if "individuals" in v["exception"])
    print(f"GLEIF: {len(out):,} of {len(tracked):,} tracked companies hold an LEI; {with_parent:,} name a parent "
          f"({foreign:,} abroad, {with_parent - foreign:,} in the UK); {people:,} owned by individuals")


if __name__ == "__main__":
    main()
