"""
sourcer/gleif.py — who owns a company, from the Global LEI register (GLEIF) — free open data, no key, no searching
(Zac, 16 Nov 2026: "automated, ideally without API usage"). A company that trades FX forwards or other derivatives must
hold a Legal Entity Identifier, and each LEI record states its direct and ultimate accounting parent (Level 2
"relationship records"), or why it has none ("reporting exceptions": owned by natural persons, non-consolidating …).

Three daily "golden copy" files, read once a run as streams (zipped CSV):
  * lei2  — every LEI: legal name, country, and the registration number (Companies House: RA000585) → our match key;
  * rr    — relationships: child LEI IS_DIRECTLY / IS_ULTIMATELY_CONSOLIDATED_BY parent LEI;
  * repex — reporting exceptions: child LEI, which parent (direct / ultimate), the reason there's none.
Column names are matched by their ending (the files use dotted names, e.g. "Entity.LegalAddress.Country").
"""

from __future__ import annotations

import csv
import functools
import io
import json
import os
import re
import time
import urllib.request
import zipfile
from typing import Iterator, Optional

from sourcer import matching

HEADERS = {"User-Agent": "fx-lead-sourcer (open-data reader)"}

INDEX = "https://goldencopy.gleif.org/api/v2/golden-copies/publishes/latest"
DIRECT = "https://goldencopy.gleif.org/api/v2/golden-copies/publishes/{kind}/latest.csv"
COMPANIES_HOUSE = {"RA000585"}   # GLEIF's code for Companies House (England & Wales, Scotland, Northern Ireland)
UK_CODES = {"GB", "JE", "GG", "IM"}
COUNTRY = {"GB": "United Kingdom", "JE": "Jersey", "GG": "Guernsey", "IM": "Isle of Man", "US": "United States",
           "DE": "Germany", "FR": "France", "NL": "Netherlands", "IE": "Ireland", "LU": "Luxembourg", "BE": "Belgium",
           "CH": "Switzerland", "SE": "Sweden", "DK": "Denmark", "NO": "Norway", "FI": "Finland", "IT": "Italy", "ES": "Spain",
           "PT": "Portugal", "AT": "Austria", "JP": "Japan", "CN": "China", "HK": "Hong Kong", "SG": "Singapore", "IN": "India",
           "CA": "Canada", "AU": "Australia", "AE": "United Arab Emirates", "KY": "Cayman Islands", "BM": "Bermuda",
           "VG": "British Virgin Islands", "IL": "Israel", "KR": "South Korea", "TW": "Taiwan", "ZA": "South Africa",
           "PL": "Poland", "CZ": "Czechia", "TR": "Turkey", "BR": "Brazil", "MX": "Mexico", "SA": "Saudi Arabia", "QA": "Qatar"}
REASONS = {"NATURAL_PERSONS": "owned by individuals (no parent company)", "NON_CONSOLIDATING": "its parent doesn't consolidate it",
           "NO_KNOWN_PERSON": "no known owner", "NON_PUBLIC": "parent not made public", "BINDING_LEGAL_COMMITMENTS": "parent withheld (legal reasons)",
           "LEGAL_OBSTACLES": "parent withheld (legal obstacles)", "DISCLOSURE_DETRIMENTAL": "parent withheld",
           "DETRIMENT_NOT_EXCLUDED": "parent withheld", "CONSENT_NOT_OBTAINED": "parent withheld (no consent)",
           "NO_LEI": "its parent has no LEI"}


def country_name(code: str) -> str:
    return COUNTRY.get((code or "").upper(), code or "")


def normalise_number(raw: str) -> str:
    """Companies House number as the register writes it: 8 characters, zero-padded digits after any prefix."""
    s = re.sub(r"\s+", "", (raw or "").upper())
    m = re.match(r"^([A-Z]{2})?(\d{1,8})$", s)
    if not m:
        return s
    prefix, digits = m.group(1) or "", m.group(2)
    return prefix + digits.zfill(8 - len(prefix))


def _urls() -> dict:
    """{lei2, rr, repex}: the latest full CSV files (direct links first, else found in the publishes index)."""
    out = {k: DIRECT.format(kind=k) for k in ("lei2", "rr", "repex")}
    try:
        found: list[str] = []

        def walk(x):
            if isinstance(x, dict):
                for v in x.values():
                    walk(v)
            elif isinstance(x, list):
                for v in x:
                    walk(v)
            elif isinstance(x, str) and x.startswith("http") and "csv" in x.lower() and "delta" not in x.lower():
                found.append(x)
        with urllib.request.urlopen(urllib.request.Request(INDEX, headers=HEADERS), timeout=60) as res:
            walk(json.load(res))
        for k in out:
            hit = next((u for u in found if re.search(rf"[/-]{k}[/-]|{k}-golden-copy", u, re.I)), None)
            if hit:
                out[k] = hit
    except Exception as e:   # the direct links still work
        print(f"GLEIF index not read ({e}); using the direct links")
    return out


def download(cache_dir: str) -> dict:
    """{lei2, rr, repex}: local paths of today's files (kept in cache_dir; re-downloaded when a day old)."""
    os.makedirs(cache_dir, exist_ok=True)
    paths = {}
    for kind, url in _urls().items():
        path = os.path.join(cache_dir, f"gleif-{kind}.csv.zip")
        fresh = os.path.exists(path) and (os.path.getmtime(path) > time.time() - 20 * 3600)
        if not fresh:
            with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=600) as res, open(path + ".part", "wb") as f:
                while chunk := res.read(1 << 20):
                    f.write(chunk)
            os.replace(path + ".part", path)
        paths[kind] = path
    return paths


def _table(path: str, wanted: dict) -> Iterator[dict]:
    """Each row of a zipped (or plain) CSV as {field: value} for the wanted fields only, each found once in the header
    by its name's ending ({"lei": ("LEI",), …}; the first ending that matches a column wins)."""
    def stream(f):
        reader = csv.reader(io.TextIOWrapper(f, encoding="utf-8", newline=""))
        header = [h.strip() for h in next(reader, [])]
        index = {}
        for field, endings in wanted.items():
            for e in endings:
                hit = next((i for i, h in enumerate(header) if h.lower() == e.lower() or h.lower().endswith("." + e.lower())), None)
                if hit is not None:
                    index[field] = hit
                    break
        print(f"  {os.path.basename(path)}: {len(header)} columns; found {', '.join(f'{k}={header[i]}' for k, i in index.items())}"
              f"{'; MISSING ' + ', '.join(k for k in wanted if k not in index) + ' — columns: ' + ', '.join(header) if len(index) < len(wanted) else ''}")
        for row in reader:
            yield {k: (row[i] if i < len(row) else "") for k, i in index.items()}
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z:
            name = next((n for n in z.namelist() if n.lower().endswith(".csv")), z.namelist()[0])
            with z.open(name) as f:
                yield from stream(f)
    else:
        with open(path, "rb") as f:
            yield from stream(f)


def owners(paths: dict, tracked: set[str]) -> dict:
    """{company number: {lei, direct, direct_country, ultimate, ultimate_country, exception}} for the tracked companies
    that hold an LEI; parents by name and full country name; `exception` says why a parent isn't given."""
    return owners_and_finds(paths, tracked)[0]


# UK companies owned from abroad that hold an LEI — a new source (29 Nov 2026, from a good lead owned abroad but run
# from the UK): a company needs an LEI to trade FX forwards or other derivatives (UK EMIR reporting), so a UK-registered
# company with an LEI and a parent abroad is very likely a foreign group's UK arm that hedges. Ones whose LEI is kept
# current (registration ISSUED) first — a lapsed LEI may mean it stopped trading derivatives. Open data (GLEIF, CC0).
FINDS_MAX = 3000


# A foreign group's name as a key to match on (30 Nov 2026, sister companies): its normalised name without the words
# every group name carries — "Acme Holdings K.K." and "ACME HOLDINGS KK" both "ACME"; under 4 letters matches nothing.
_GROUP_WORDS = {"HOLDING", "HOLDINGS", "GROUP", "CORPORATION", "CORP", "INC", "INCORPORATED", "AG", "GMBH", "SA", "SPA",
                "SRL", "SAS", "BV", "NV", "KK", "AB", "AS", "ASA", "OY", "OYJ", "CO", "COMPANY", "LTD", "LIMITED", "PLC",
                "LLC", "LP", "SE", "KG", "PTY", "PTE", "BHD", "SDN", "INTERNATIONAL", "GLOBAL", "THE", "AND"}


def resolve_top(rel, lei):
    """Follow active consolidation links. A loop has no usable top."""
    seen = set()
    while lei and lei not in seen:
        seen.add(lei)
        links = rel.get(lei, {})
        parent = links.get("ultimate") or links.get("direct")
        if not parent:
            return lei
        lei = parent
    return ""


@functools.lru_cache(maxsize=200_000)
def group_key(name: str) -> str:
    words = [w for w in matching.normalise_name(name or "").split() if w not in _GROUP_WORDS and len(w) > 1]
    key = " ".join(words)
    return key if len(key.replace(" ", "")) >= 4 else ""


# The parent check (Zac, 13 Dec 2026: "we need a parent checker developed a lot more"): what kind of group owns a UK arm,
# from the same three files — how many companies its top parent consolidates and in how many countries, and who owns the
# top: a parent with no parent of its own must say why — "natural persons" (a family's or a person's group) or "no known
# person" (no one controls it: often a widely held, listed group). The parent of a company with no LEI of its own is found
# by its name and country (the ownership register's owner abroad, `abroad`): most UK arms don't hold one.
TOP_OWNER = {"NATURAL_PERSONS": "individuals", "NO_KNOWN_PERSON": "no controlling owner", "NON_PUBLIC": "not made public",
             "NON_CONSOLIDATING": "not consolidated"}
_COUNTRY_CODE = {v.lower(): k for k, v in COUNTRY.items()}
_COUNTRY_CODE.update({"usa": "US", "united states of america": "US", "the netherlands": "NL", "holland": "NL", "republic of ireland": "IE",
                      "czech republic": "CZ", "korea": "KR", "uae": "AE", "dubai": "AE", "england": "GB", "scotland": "GB", "wales": "GB"})


def country_code(name: str) -> str:
    """'Germany' / 'The Netherlands' / 'Republic of Ireland' → 'DE' / 'NL' / 'IE' ('' when not known)."""
    n = re.sub(r"[^a-z ]", "", (name or "").lower()).strip()
    return _COUNTRY_CODE.get(n) or next((c for k, c in _COUNTRY_CODE.items() if n.startswith(k + " ") or n == k), "")


def owners_and_finds(paths: dict, tracked: set[str], finds_max: int = 0, seeds: Optional[dict] = None,
                     abroad: Optional[dict] = None) -> tuple[dict, list[dict]]:
    """(owners of the tracked companies — see owners(); up to finds_max untracked Companies House companies with an
    active LEI whose ultimate, else direct, parent is registered outside the UK: [{company_number, company_name, lei,
    lei_status, parent, parent_country, sibling}], sister companies first, then current LEIs) — one read of the three
    files. `seeds` ({numbers, names}): the groups to find sister companies of (Zac, 30 Nov 2026: more companies like his
    good leads owned abroad and run from the UK) — the parents of the tracked companies `numbers` (their LEIs), and the
    foreign owners `names` (by group_key)."""
    # pass 1 — relationships (small): child LEI → {direct, ultimate} parent LEI; how many each top parent consolidates
    rel: dict[str, dict] = {}
    group_n: dict[str, int] = {}
    for row in _table(paths["rr"], {"child": ("StartNode.NodeID",), "parent": ("EndNode.NodeID",),
                                    "kind": ("RelationshipType",), "status": ("RelationshipStatus",)}):
        if row.get("status", "").upper() not in ("ACTIVE", "") or not row.get("child") or not row.get("parent"):
            continue
        kind = row.get("kind", "").upper()
        if "ULTIMATELY" in kind:
            rel.setdefault(row["child"], {})["ultimate"] = row["parent"]
        elif "DIRECTLY" in kind:
            rel.setdefault(row["child"], {})["direct"] = row["parent"]
    # Count each child once against the same top used for its classification.
    for child in rel:
        top = resolve_top(rel, child)
        if top:
            group_n[top] = group_n.get(top, 0) + 1
    # pass 2 — every LEI: our companies by number; names and countries of every parent; untracked UK children
    parents = {p for r in rel.values() for p in r.values()}
    # the owners abroad to find by name ({company number: "Name (Country)"}): group key + country code → numbers
    wanted: dict[tuple[str, str], list[str]] = {}
    for number, owner in (abroad or {}).items():
        m = re.match(r"^(.*?)\s*\(([^()]*)\)\s*$", owner or "")
        name, place = (m.group(1), m.group(2)) if m else (owner or "", "")
        key, code = group_key(name), country_code(place)
        if key and code and number in tracked:
            wanted.setdefault((key, code), []).append(number)
    matches: dict[str, list] = {}           # company number → every LEI matching its owner's name and country
    by_name: dict[str, str] = {}            # company number → the parent's LEI, found by name
    group_countries: dict[str, set] = {}    # top parent LEI → the countries of the companies it consolidates
    lei_of: dict[str, str] = {}
    entity: dict[str, tuple[str, str]] = {}
    children: list[dict] = []
    for row in _table(paths["lei2"], {"lei": ("LEI",), "name": ("Entity.LegalName", "LegalName"),
                                      "country": ("Entity.LegalAddress.Country", "LegalAddress.Country"),
                                      "authority": ("RegistrationAuthority.RegistrationAuthorityID", "RegistrationAuthorityID"),
                                      "number": ("RegistrationAuthority.RegistrationAuthorityEntityID", "RegistrationAuthorityEntityID"),
                                      "entity_status": ("Entity.EntityStatus", "EntityStatus"),
                                      "reg_status": ("Registration.RegistrationStatus", "RegistrationStatus")}):
        lei = row.get("lei", "")
        top = resolve_top(rel, lei) if lei in rel else ""
        if top and row.get("country"):
            group_countries.setdefault(top, set()).add(row["country"].upper())
        if wanted and row.get("entity_status", "ACTIVE").upper() in ("ACTIVE", ""):
            hit = wanted.get((group_key(row.get("name", "")), row.get("country", "").upper()))
            for number in hit or []:
                matches.setdefault(number, []).append(lei)
                entity[lei] = (row.get("name", ""), row.get("country", ""))
        if row.get("authority", "").upper() in COMPANIES_HOUSE:
            number = normalise_number(row.get("number", ""))
            if number in tracked:
                lei_of[number] = lei
                entity[lei] = (row.get("name", ""), row.get("country", ""))
            elif finds_max and lei in rel and row.get("entity_status", "ACTIVE").upper() in ("ACTIVE", ""):
                children.append({"company_number": number, "company_name": row.get("name", ""), "lei": lei,
                                 "lei_status": row.get("reg_status", "").upper()})
        if lei in parents:
            entity[lei] = (row.get("name", ""), row.get("country", ""))
    # pass 3 — reporting exceptions for our LEIs (why no ultimate parent is given), and for the top parents of our
    # companies (who owns the top: individuals, no one in control …)
    # Several matches are ambiguous only when they lead to different groups (13 Dec 2026): a family's operating company
    # and its holding company ("Acme S.p.A." and "Acme Holding S.p.A." — group_key drops "Holding") are one group, and
    # its top is the parent. Different tops: no answer rather than another company's group.
    for number, leis in matches.items():
        top_set = {resolve_top(rel, l) or l for l in leis}
        if len(top_set) == 1:
            top = next(iter(top_set))
            by_name[number] = top if top in leis or top in entity else leis[0]
    ours = set(lei_of.values())
    def top_of(lei: str) -> str:
        return resolve_top(rel, lei)
    tops = {top_of(rel.get(l, {}).get("ultimate") or rel.get(l, {}).get("direct", "")) for l in ours} | {top_of(l) for l in by_name.values()}
    tops.discard("")
    top_why: dict[str, str] = {}
    why: dict[str, str] = {}
    for row in _table(paths["repex"], {"lei": ("LEI",), "category": ("ExceptionCategory", "Category", "Exception.Category"),
                                       "reason": ("Exception.Reason.1", "ExceptionReason", "ExceptionReason1", "Reason", "Exception.Reason", "ExceptionReasons")}):
        if row.get("lei") in ours and "ULTIMATE" in row.get("category", "").upper():
            reason = row.get("reason", "").upper()
            why[row["lei"]] = REASONS.get(reason, reason.replace("_", " ").lower())
        if row.get("lei") in tops and "ULTIMATE" in row.get("category", "").upper():
            top_why[row["lei"]] = row.get("reason", "").upper()
    def group_of(top: str) -> dict:
        """The parent check's numbers for a top parent LEI: its size, countries and who owns it."""
        if not top:
            return {}
        reason = top_why.get(top, "")
        return {"top_lei": top, "top_name": entity.get(top, ("", ""))[0], "group_size": group_n.get(top, 0) + 1, "group_countries": len(group_countries.get(top, set()) | {entity.get(top, ("", ""))[1].upper()} - {""}),
                "top_owner": TOP_OWNER.get(reason, reason.replace("_", " ").lower())}
    out = {}
    for number, lei in lei_of.items():
        r = rel.get(lei, {})
        d, u = entity.get(r.get("direct", ""), ("", "")), entity.get(r.get("ultimate", ""), ("", ""))
        out[number] = {"lei": lei, "direct": d[0], "direct_country": country_name(d[1]), "ultimate": u[0],
                       "ultimate_country": country_name(u[1]), "uk": (u[1] or d[1] or "GB").upper() in UK_CODES if (u[0] or d[0]) else None,
                       "exception": why.get(lei, ""), **group_of(top_of(r.get("ultimate") or r.get("direct", "")))}
    # no parent from its own LEI record: the owner abroad, found by name — the group it heads (or belongs to)
    for number, plei in by_name.items():
        if out.get(number, {}).get("ultimate") or out.get(number, {}).get("direct"):
            continue
        top = top_of(plei)
        if not top:
            continue
        t = entity.get(top, ("", ""))
        out[number] = {**out.get(number, {}), "parent_lei": plei, "parent_found_by": "name", "ultimate": t[0] or entity[plei][0],
                       "ultimate_country": country_name(t[1] or entity[plei][1]), "uk": False, **group_of(top)}
    seeds = seeds or {}
    seed_leis: set[str] = set()
    for number in seeds.get("numbers") or []:
        r = rel.get(lei_of.get(number, ""), {})
        seed_leis |= {x for x in (r.get("ultimate"), r.get("direct")) if x}
    seed_keys = {k for k in (group_key(n) for n in seeds.get("names") or []) if k}
    finds = []
    for c in children:
        r = rel[c["lei"]]
        name, country = entity.get(r.get("ultimate") or r.get("direct", ""), ("", ""))
        if name and country and country.upper() not in UK_CODES:
            parents_here = [x for x in (r.get("ultimate"), r.get("direct")) if x]
            sibling = bool(set(parents_here) & seed_leis) or any(
                group_key(entity.get(x, ("", ""))[0]) in seed_keys for x in parents_here if group_key(entity.get(x, ("", ""))[0]))
            finds.append({**c, "parent": name, "parent_country": country_name(country), "sibling": sibling})
    finds.sort(key=lambda f: (not f["sibling"], f["lei_status"] != "ISSUED", f["company_name"]))
    return out, finds[:finds_max]


def discoveries(finds: list[dict], today: str) -> dict:
    """The finder's discoveries file (main.py LEI_FINDS_FILE): each find as a row it checks, with how it was found."""
    return {"made_at": today, "rows": [{
        "company_number": f["company_number"], "company_name": f["company_name"], "discovered": today,
        "discovered_by": ("LEI register: sister company of a lead you rate — " if f.get("sibling") else "LEI register: ")
                         + f"UK arm of {f['parent']} ({f['parent_country']})"
                         + ("" if f["lei_status"] == "ISSUED" else f" — LEI {f['lei_status'].lower() or 'not current'}"),
        "source": "lei_register", "source_url": f"https://search.gleif.org/#/record/{f['lei']}",
        # a sister company of a group he rates first (the finder reads unread LEI finds in this order, main.py)
        "filed_fx_score": 60 if f.get("sibling") else 50 if f["lei_status"] == "ISSUED" else 45} for f in finds]}


def save(out: dict, path: str) -> None:
    with open(path, "w") as f:
        json.dump({"companies": out}, f)


def load(path: Optional[str]) -> dict:
    try:
        return json.load(open(path)).get("companies", {}) if path else {}
    except (OSError, ValueError):
        return {}
