"""
sourcer/control.py — where a company's finance decisions are made: in the UK, or by a parent abroad (Zac, 16 Nov
2026: "come up with indicators that can qualify or disqualify … look for clues in the accounts that decide whether the
decisions in terms of finances happen in the UK"). Read from the accounts already downloaded, no extra calls:

  * the accounts' own words — treasury or FX "managed centrally by the group / the parent", a group cash pool, the
    parent's letter of support, facilities provided by the parent, amounts owed to the parent (run from abroad) — or
    the company's own revolving credit facility / bank facilities, a UK-based treasury team (decided here);
  * the board — how many current directors live in the UK (`board_line`, from the Companies House officers already read).

Each clue keeps its sentence; the dashboard (`src/accounts/control.js`) weighs them with the owner, the lender and the
company's own hedging into a verdict and the questions to ask.
"""

from __future__ import annotations

import re

# (kind, side, pattern) — side "abroad": decisions sit with the group / parent; "uk": the UK company decides itself.
_CLUES = [
    ("group_treasury", "abroad", r"\btreasury\b[^.]{0,120}\b(?:managed|carried out|undertaken|performed|handled|operated|co-?ordinated)\b[^.]{0,40}"
                                 r"\b(?:centrally|at group level|by the (?:ultimate )?(?:parent|group)|by (?:its|the company'?s) (?:ultimate )?parent)"),
    ("fx_by_group", "abroad", r"\b(?:foreign (?:exchange|currency)|currency|exchange rate)\b[^.]{0,120}\b(?:managed|monitored|hedged|undertaken)\b[^.]{0,40}"
                              r"\b(?:centrally|at group level|by the (?:ultimate )?(?:parent|group)|on a group basis|by group treasury)"),
    ("fx_by_group", "abroad", r"\b(?:group|parent(?: company)?)'?s? (?:central )?treasury (?:function|department|team)\b"),
    # the parent takes the currency itself (12 Dec 2026, a spot check of the accounts of UK arms: "managed at group level
    # where an annual euro-sterling exchange rate is set … the company then being invoiced in sterling") — nothing to hedge here
    ("fx_by_group", "abroad", r"\b(?:invoiced|billed|charged) (?:by (?:the|its) (?:parent|group)[^.]{0,40})?in (?:sterling|pounds sterling|GBP)\b"
                              r"|\bexchange rate (?:is |was )?(?:set|fixed|agreed)\b[^.]{0,60}\b(?:by the group|at group level|by the parent|with the parent)"
                              r"|\b(?:annual|budget) (?:euro|dollar)?-?(?:sterling )?exchange rate is set\b"),
    # … or holds the other side of its hedges ("forward currency contracts in which the Company's ultimate parent is the
    # counterparty", the same spot check): the group's treasury, not a bank the UK picks
    ("fx_by_group", "abroad", r"\bforward[^.]{0,120}\b(?:the company'?s |its )?(?:ultimate |immediate )?parent(?: company| undertaking)? is the counterparty"
                              r"|\bcounterpart(?:y|ies)\b[^.]{0,40}\b(?:is|are) (?:the|its) (?:ultimate |immediate )?(?:parent|group treasury)"),
    ("cash_pool", "abroad", r"\b(?:group|notional|zero[- ]balancing)?\s*cash[- ]pool(?:ing)?\b"),
    ("parent_support", "abroad", r"\b(?:letter of (?:financial )?support|(?:continued|ongoing) (?:financial )?support)\b[^.]{0,80}\b(?:parent|ultimate|group|holding)\b"
                                 r"|\b(?:parent|ultimate parent|holding company)\b[^.]{0,60}\b(?:confirmed|agreed|undertaken)\b[^.]{0,40}\bsupport\b"),
    ("group_funding", "abroad", r"\b(?:funded|financed|facilities (?:are |is )?provided|funding (?:is )?provided)\b[^.]{0,40}\bby (?:the|its) (?:ultimate )?(?:parent|group|holding)"
                                r"|\bparty to (?:the|a) group(?:'s)? (?:banking|borrowing|facility|facilities|financing)"),
    ("owed_to_parent", "abroad", r"\bamounts? owed to (?:the |its )?(?:immediate |ultimate )?(?:parent(?: company| undertaking)?|holding company)\b"),
    # the group's shares on a stock exchange (13 Dec 2026, the parent check: "with its shares listed on the Euronext
    # Brussels stock exchange", in a UK arm's note on its ultimate parent) — a listed group, which usually runs treasury
    # centrally; a lean, not a verdict
    ("listed_parent", "abroad", r"\b(?:ultimate|parent|holding)\b[^.]{0,160}\b(?:shares|stock|equity)?\s*(?:are |is )?(?:listed|quoted|traded)\b"
                                r"[^.]{0,20}\bon (?:the )?[^.]{0,50}(?:stock exchange|bourse|b[öo]rse|borsa|euronext|nasdaq|nyse|six swiss)"),
    ("own_rcf", "uk", r"\b(?:the company|the group|we)\b[^.]{0,60}\b(?:has|have|holds?|entered into|agreed|renewed|extended)\b[^.]{0,60}\brevolving credit facilit(?:y|ies)\b"
                      r"|\brevolving credit facilit(?:y|ies)\b[^.]{0,60}\bwith (?:HSBC|Barclays|Lloyds|NatWest|Santander|Bank of Scotland|Royal Bank|Investec|Clydesdale|Virgin Money|Close Brothers|Shawbrook|Allica)"),
    ("uk_treasury", "uk", r"\btreasury (?:function|team|department)\b[^.]{0,60}\b(?:in|based in|located in) the (?:UK|United Kingdom)\b"),
    # Signs the UK company runs its own money (29 Nov 2026, from a good lead owned abroad but run from the UK: its
    # strategic report says how *the company* handles its currency, its accounts name its own UK bankers, and a UK
    # senior management board): the company's own voice on its currency risk (a sentence naming the group or parent
    # isn't — that's the group's); its bankers named in the company information; a UK management board.
    ("own_fx_policy", "uk", r"\b(?:the company|we)(?:'s)?\b[^.]{0,30}\b(?:achieves?|manages?|mitigates?|monitors?|hedges?|reduces?|"
                            r"minimi[sz]es?|seeks? to|uses?)\b[^.]{0,100}\b(?:foreign (?:exchange|currency)|currenc(?:y|ies)|exchange rates?)\b"),
    # … or naming itself (12 Dec 2026: the best lead yet wrote "<Name> UK mitigates currency risk through the use of foreign
    # exchange forward contracts" — its own name, capitalised, ending UK / Limited / Ltd, not "the group")
    ("own_fx_policy", "uk", r"(?-i:\b(?:[A-Z][A-Za-z&.'-]+ ){1,3}(?:UK|\(UK\)|U\.K\.|Ltd|Limited))\b[^.]{0,20}\b(?:manages?|mitigates?|hedges?|"
                            r"monitors?|reduces?|minimi[sz]es?|uses?)\b[^.]{0,100}\b(?:foreign (?:exchange|currency)|currenc(?:y|ies)|exchange rates?)\b"),
    ("uk_bankers", "uk", r"\bBankers\s*:?\s+(?:HSBC|Barclays|Lloyds|NatWest|National Westminster|Santander|Bank of Scotland|"
                         r"Royal Bank of Scotland|Clydesdale|Yorkshire Bank|Virgin Money|Handelsbanken|Metro Bank|Coutts|Allica|"
                         r"Investec|Close Brothers|Shawbrook|Arbuthnot|Cynergy|Aldermore|Co-operative Bank|Nationwide)"),
    ("uk_management", "uk", r"\b(?:senior management board|UK (?:management|leadership|executive) (?:team|board)|"
                            r"local management (?:team|board))\b"),
]
_COMPILED = [(k, side, re.compile(p, re.I)) for k, side, p in _CLUES]
_POLICY = re.compile(r"\b(?:accounting polic|is defined as|means\b|IFRS|FRS 10[0-9]|standard requires)", re.I)
MAX_CLUES = 4


def _sentence(text: str, start: int, end: int) -> str:
    a = max(text.rfind(". ", 0, start), text.rfind("\n\n", 0, start))
    b = text.find(". ", end)
    s = " ".join(text[(a + 2 if a >= 0 else max(0, start - 200)):(b + 1 if b >= 0 else end + 200)].split())
    return s[:220]


def text_clues(text: str) -> list[dict]:
    """[{kind, side, quote}] — at most one per kind, policy boilerplate skipped, abroad clues first."""
    found: dict[str, dict] = {}
    for kind, side, rx in _COMPILED:
        if kind in found:
            continue
        for m in rx.finditer(text or ""):
            quote = _sentence(text, m.start(), m.end())
            if _POLICY.search(quote):
                continue
            # a revolving facility that belongs to the parent is the group's, not the company's own
            if kind == "own_rcf" and re.search(r"\b(?:parent|group's|ultimate)\b", quote, re.I) and not re.search(r"\bthe group\b", quote, re.I):
                continue
            # the company's own voice on currency, not the group's or the parent's
            if kind == "own_fx_policy" and re.search(r"\b(?:group|parent|holding company|ultimate)\b", quote, re.I):
                continue
            found[kind] = {"kind": kind, "side": side, "quote": quote}
            break
    return sorted(found.values(), key=lambda c: c["side"] != "abroad")[:MAX_CLUES]


def merge_clues(*joined: str) -> str:
    """Two or more control_clues strings as one: each kind once (the first seen), abroad first, MAX_CLUES at most."""
    seen: dict[str, str] = {}
    for one in joined:
        for entry in (one or "").split(" ‖ "):
            parts = entry.split("|", 2)
            if len(parts) == 3 and parts[1] not in seen:
                seen[parts[1]] = entry
    return " ‖ ".join(sorted(seen.values(), key=lambda e: not e.startswith("abroad|"))[:MAX_CLUES])


def text_evidence(text: str) -> dict:
    """{control_clues, ultimate_parent…}: 'side|kind|quote' entries joined by ' ‖ ' for the list row, and the ultimate
    parent the accounts name (blank when none)."""
    return {"control_clues": " ‖ ".join(f"{c['side']}|{c['kind']}|{c['quote'].replace('‖', ' ')}" for c in text_clues(text)),
            **ultimate_parent(text)}


def _is_uk(place: str) -> bool:
    return bool(re.search(r"\b(?:united kingdom|england|scotland|wales|northern ireland|great britain|uk|british|english|scottish|welsh)\b",
                          place or "", re.I))


def board_line(directors: list[dict]) -> str:
    """'3 of 4 directors live in the UK' from the current directors' country of residence ('' when none known)."""
    known = [d for d in directors or [] if d.get("country_of_residence")]
    if not known:
        return ""
    uk = sum(1 for d in known if _is_uk(d["country_of_residence"]))
    return f"{uk} of {len(known)} directors live in the UK"


# "The ultimate parent undertaking is Acme Holding GmbH, a company incorporated in Germany." / "The company's ultimate
# controlling party is Acme Inc., registered in the United States." — who owns it at the top, and where (Zac, 16 Nov
# 2026: "figure out who owns them and whether they're based in the UK — our primary targets").
_ULTIMATE = re.compile(
    r"\b(ultimate (?:parent(?: undertaking| company| entity)?|holding company|controlling (?:party|entity|undertaking))|"
    r"immediate (?:parent(?: undertaking| company)?|holding company))\b[^.]{0,60}?\b(?:is|was|are|being)\s+"
    r"(?:the\s+)?([A-Z][\w&'’.\- ]{2,80}?)\s*(?:,|\(|\bwhich\b|\ba company\b|\bincorporated\b|\bregistered\b|\bdomiciled\b|\bbased\b)"
    r"[^.]{0,100}?\b(?:incorporated|registered|domiciled|based|established)\s+(?:and\s+\w+\s+)?in\s+(?:the\s+)?"
    r"([A-Z][A-Za-z.]+(?:\s+(?:of\s+)?[A-Z][A-Za-z.]+){0,3})", re.S)


# Many accounts name the parent without saying where it's incorporated ("The ultimate parent undertaking and
# controlling party is Acme Holdings Limited.") or only as "The company is a wholly owned subsidiary of Acme GmbH"
# (28 Nov 2026: ten subsidiaries' accounts read, none matched the sentence-with-a-country above). Those count when the
# name ends as a company's does (Limited, GmbH, Inc …) — never a person ("The ultimate controlling party is Mr J Smith").
_NAME = (r"([A-Z0-9][\w&'’\-.]*(?:\s+(?:\(?[A-Z0-9&][\w&'’\-.]*\)?|of|and|de|du|des|la|le|van|von|der|den|et|y))*)")
# the lead-in words in any case ("Ultimate parent company: …" as a heading), the name as written (capitalised words)
_PARENT_NAMED = re.compile(
    r"\b((?i:ultimate (?:parent(?: undertaking| company| entity)?|holding company|controlling (?:party|entity|undertaking))|"
    r"immediate (?:parent(?: undertaking| company)?|holding company)|parent (?:company|undertaking)))\b[^.]{0,60}?"
    r"\b(?i:is|was|being)\s+(?:(?i:the)\s+)?" + _NAME, re.S)
_SUBSIDIARY_OF = re.compile(
    r"\b(?i:company\s+is\s+(?:a\s+)?(?:wholly[- ]owned\s+)?subsidiary(?:\s+undertaking|\s+company)?\s+of)\s+(?:(?i:the)\s+)?"
    + _NAME + r"(?:[^.]{0,100}?\b(?:incorporated|registered|domiciled)\s+(?:and\s+\w+\s+)?in\s+(?:the\s+)?"
    r"([A-Z][A-Za-z.]+(?:\s+(?:of\s+)?[A-Z][A-Za-z.]+){0,3}))?", re.S)
_COMPANY_END = re.compile(
    r"(?:limited|ltd|plc|p\.l\.c|llp|llc|inc|incorporated|corporation|corp|company|co|gmbh|ag|se|sa|s\.a|bv|b\.v|nv|n\.v|ab|"
    r"a/s|asa|as|oy|oyj|spa|s\.p\.a|sas|s\.a\.s|srl|s\.r\.l|sarl|lp|l\.p|holdings|group|pty|kk|k\.k|bhd|pte|kg|ltda|sl|s\.l|nl)"
    r"\.?$", re.I)
_CONNECTORS = {"of", "and", "de", "du", "des", "la", "le", "van", "von", "der", "den", "et", "y"}
_DEFINITION = re.compile(r"\b(?:is defined as|means\b)", re.I)


def _company_name(raw: str) -> str:
    """The name as the accounts give it, when it ends as a company's does; '' otherwise (a person, 'the Smith family')."""
    words = (raw or "").strip(" ,;").split()
    while words and words[-1].lower() in _CONNECTORS:
        words.pop()
    if len(words) < 2 or not _COMPANY_END.search(words[-1]) or re.match(r"(?:Mr|Mrs|Ms|Miss|Dr|Sir|Lord|Lady)\.?$", words[0]):
        return ""
    return " ".join(words).rstrip(".")[:100]


def ultimate_parent(text: str) -> dict:
    """{ultimate_parent, ultimate_parent_country, ultimate_parent_evidence} — the ultimate parent the accounts name and
    where it's incorporated; best first: an ultimate parent with its country, one named without, an immediate parent
    with its country, an immediate / plain parent named without, then "the company is a subsidiary of X". Blank when
    none."""
    text = text or ""
    found: list[tuple[int, int, dict]] = []
    for m in _ULTIMATE.finditer(text):
        kind, name, country = m.group(1).lower(), m.group(2).strip(" ,"), m.group(3).strip(" .")
        if re.match(r"(?:the company|the group|this company)$", name, re.I):
            continue
        quote = _sentence(text, m.start(), m.end())
        if _POLICY.search(quote):
            continue
        found.append((0 if kind.startswith("ultimate") else 2, m.start(),
                      {"ultimate_parent": name[:100], "ultimate_parent_country": country[:40], "ultimate_parent_evidence": quote}))
    for m in _PARENT_NAMED.finditer(text):
        name = _company_name(m.group(2))
        quote = _sentence(text, m.start(), m.end())
        if not name or _DEFINITION.search(quote):
            continue
        found.append((1 if m.group(1).lower().startswith("ultimate") else 3, m.start(),
                      {"ultimate_parent": name, "ultimate_parent_country": "", "ultimate_parent_evidence": quote}))
    for m in _SUBSIDIARY_OF.finditer(text):
        name = _company_name(m.group(1))
        quote = _sentence(text, m.start(), m.end())
        if not name or _DEFINITION.search(quote):
            continue
        found.append((4, m.start(), {"ultimate_parent": name, "ultimate_parent_country": (m.group(2) or "").strip(" .")[:40],
                                     "ultimate_parent_evidence": quote}))
    if not found:
        return {"ultimate_parent": "", "ultimate_parent_country": "", "ultimate_parent_evidence": ""}
    return min(found, key=lambda f: (f[0], f[1]))[2]
