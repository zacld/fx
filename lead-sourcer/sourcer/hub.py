"""
sourcer/hub.py — what a UK company does for a wider group or region, and whether it runs money itself, in its own
accounts' words (the strategic and directors' reports). From the strategic review of 29 Nov 2026: "which UK entities
really run the money" — a UK company that is a group's European headquarters, its spare-parts and service hub for
Europe, a shared-services centre, or that runs the group's treasury moves far more currency than its UK sales suggest,
and the decision is made here.

Two kinds of finding (`ROLES`), each with the sentence that says so:
  hub       a regional role: European / EMEA / international headquarters, a distribution, spare-parts or service hub
            for other countries, a shared-services centre, responsibility for sales or service across Europe / EMEA
  treasury  money run here: the company manages the group's treasury, cash pooling or foreign exchange, or settles
            intercompany balances across borders

Sentences about someone else's role are left out: the parent's headquarters abroad ("the group's European headquarters
in Munich"), treasury run by the parent ("managed by the parent's group treasury"), and policy definitions. Every value
comes from the accounts; blank when they say nothing. Rule-based; no AI.
"""

from __future__ import annotations

import re
from typing import Optional

# (label, kind, pattern) — the first match of each label counts, in this order
ROLES = [
    ("European headquarters", "hub", re.compile(
        r"\b(?:European|EMEA|EU|international|regional|global|worldwide)\s+(?:head\s*quarters|HQ|head\s+office)\b", re.I)),
    ("Spare parts / service hub", "hub", re.compile(
        r"\b(?:spare\s+parts?|spares|aftermarket|after[- ]sales|parts)\s+(?:and\s+(?:service|servicing|support)\s+)?"
        r"(?:distribution\s+)?(?:centre|center|hub|warehouse|operations?|business)\b[^.]{0,80}?"
        r"\b(?:Europe|European|EMEA|international|worldwide|global|overseas|other countries|the Middle East|Africa)\b", re.I)),
    ("Distribution hub for other countries", "hub", re.compile(
        r"\b(?:European|EMEA|international|regional|global)\s+(?:distribution|logistics|service|support|sales)\s+"
        r"(?:centre|center|hub|operations?)\b", re.I)),
    ("Shared services centre", "hub", re.compile(r"\bshared[- ]service(?:s)?\s+(?:centre|center|function|hub)\b", re.I)),
    ("Runs sales or service across a region", "hub", re.compile(
        r"\b(?:responsib\w+|accountab\w+)\s+for\s+(?:the\s+)?(?:group'?s\s+)?(?:sales|distribution|service|servicing|"
        r"operations|support|marketing)[^.]{0,60}?\b(?:in|across|throughout|for)\s+(?:the\s+)?(?:Europe|EMEA|"
        r"the Middle East|Africa|Scandinavia|Nordics|Benelux|international markets|overseas markets|other territories)\b", re.I)),
    ("Runs group treasury", "treasury", re.compile(
        r"\b(?:manages?|managing|operates?|runs|is responsible for|undertakes?|provides?)\s+(?:the\s+)?"
        r"(?:group'?s\s+|its\s+subsidiaries'?\s+)?(?:treasury|cash management|cash pool(?:ing)?|"
        r"foreign exchange|currency hedging|hedging)\b[^.]{0,40}?\b(?:for|of|on behalf of|across)\s+(?:the\s+)?"
        r"(?:group|subsidiar\w+|fellow|other group companies)", re.I)),
    ("Cash pooling", "treasury", re.compile(r"\b(?:notional\s+)?cash[- ]pool(?:ing)?\s+(?:arrangement|facility|structure)\b", re.I)),
    ("Intercompany settlements", "treasury", re.compile(
        r"\b(?:intercompany|inter-company|intra-group)\s+(?:settlements?|netting|payments?|trading balances?)\b"
        r"[^.]{0,80}?\b(?:currenc\w+|foreign|overseas|Euro|USD|EUR|dollar)", re.I)),
]

# a sentence about another company's role, not this one's
_SOMEONE_ELSE = re.compile(
    r"\b(?:parent|ultimate (?:holding|parent)|controlling party|holding company)\b[^.]{0,60}?"
    r"\b(?:head\s*quarters|HQ|treasury|manages?|managed|is responsible)\b|"
    r"\b(?:managed|run|handled|undertaken|centralised|centralized)\s+(?:centrally\s+)?by\s+(?:the\s+)?"
    r"(?:parent|ultimate|group treasury|head office)|"
    r"\b(?:head\s*quarters|HQ|head\s+office)\s+(?:is\s+|are\s+)?(?:located\s+|based\s+)?in\s+(?!the UK|the United Kingdom|"
    r"England|Scotland|Wales|Northern Ireland|London|Britain)[A-Z]", re.I)
# accounting-policy wording, not a description of the business
_POLICY = re.compile(r"\b(?:policy|policies|IFRS|FRS 102|are translated|is translated|recognised in)\b", re.I)


def _sentence(text: str, start: int, end: int) -> str:
    left = max(text.rfind(". ", 0, start), text.rfind("\n", 0, start))
    right = min([i for i in (text.find(". ", end), text.find("\n", end)) if i != -1] or [len(text)])
    return re.sub(r"\s+", " ", text[left + 1:right + 1]).strip()[:300]


def text_evidence(text: str) -> dict:
    """{"regional_roles": [{"role", "kind", "sentence"}]} from an accounts document's text."""
    found: list[dict] = []
    for label, kind, pattern in ROLES:
        for m in pattern.finditer(text or ""):
            sentence = _sentence(text, m.start(), m.end())
            if _SOMEONE_ELSE.search(sentence) or _POLICY.search(sentence):
                continue
            found.append({"role": label, "kind": kind, "sentence": sentence})
            break
    return {"regional_roles": found[:4]}


def columns(facts: Optional[dict], accounts_url: str = "", source: str = "accounts") -> dict:
    """The row's columns: regional_role (labels, " | "), regional_role_kind ("hub" / "treasury" / both),
    regional_role_evidence (the first sentence, quoted, with its source) and regional_role_url."""
    roles = (facts or {}).get("regional_roles") or []
    if not roles:
        return {"regional_role": "", "regional_role_kind": "", "regional_role_evidence": "", "regional_role_url": ""}
    kinds = sorted({r["kind"] for r in roles}, key=lambda k: ("treasury", "hub").index(k))
    return {"regional_role": " | ".join(r["role"] for r in roles),
            "regional_role_kind": " ".join(kinds),
            "regional_role_evidence": " | ".join(f"“{r['sentence']}” ({source})" for r in roles[:2]),
            "regional_role_url": accounts_url}


def columns_names() -> list[str]:
    return ["regional_role", "regional_role_kind", "regional_role_evidence", "regional_role_url"]
