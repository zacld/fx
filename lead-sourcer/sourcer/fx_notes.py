"""
sourcer/fx_notes.py — what a company's own accounts say about its currency
business, read from the document already downloaded (no extra calls, no AI):

  fx_currencies    currencies the accounts tie to the business: "principal exposures are to the US dollar and
                   euro", "purchases are made in euros", "sales invoiced in US dollars" (not every passing mention)
  fx_forwards      forward contracts with their size: "forward contracts to purchase US$5.2m (2023: US$3.1m)",
                   "fair value of forward contracts £45,000", a table row in the notes ("Derivative forward
                   contracts 43,393"), or the hedging reserve (the open hedges' value, when they hedge currency only)
  fx_balances      balances held in foreign currency: "trade debtors include £2.3m denominated in euros", or a
                   currency-profile table ("US dollar 1,234 / Euro 567")
  fx_sensitivity   the effect of a currency move: "a 10% weakening of sterling against the US dollar would have
                   reduced profit by £450,000"

Each item keeps the sentence (or table row) it came from and its page (0 when the document has no pages, a tagged
iXBRL filing), so the Accounts page can quote it and link to it. Nothing is converted or estimated: amounts are
shown in the currency the accounts give them in.

columns() turns them (with turnover by region, the FX gain/loss and how they handle FX today) into the row's
columns, and filed_proof() scores how much the filings themselves prove about the company's FX — the Accounts
page's "Hottest" order.
"""

from __future__ import annotations

import re
from typing import Optional

from sourcer import hooks, incumbent

# --- Amounts ---------------------------------------------------------------------------------------------------

_SYMBOLS = {"£": "GBP", "$": "USD", "€": "EUR", "US$": "USD", "U.S.$": "USD"}
_CODE_LIST = "GBP|USD|EUR|CNY|RMB|JPY|CHF|SEK|NOK|DKK|PLN|CAD|AUD|NZD|HKD|SGD|INR|ZAR|AED|TRY|CZK|HUF"
_MULT = {"m": 1e6, "mn": 1e6, "million": 1e6, "bn": 1e9, "billion": 1e9, "k": 1e3, "thousand": 1e3, "'000": 1e3,
         "’000": 1e3}
_NUM = r"\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?"
_MULT_RE = r"(?:\s?(?P<mult>m\b|mn\b|million\b|bn\b|billion\b|k\b|thousand\b|['’]000\b))?"
# "£5.2m", "US$3.1 million", "€2,500,000", "USD 3.1m", "$4m" (not "A$4m" / "HK$4m": other dollars)
_MONEY_RE = re.compile(
    rf"(?P<ccy>US\$|U\.S\.\$|£|€|(?<![A-Za-z])\$|\b(?:{_CODE_LIST})\b)\s?(?P<num>{_NUM}){_MULT_RE}", re.I)
# "5,000,000 euros", "3.1 million US dollars"
_MONEY_WORDS_RE = re.compile(
    rf"(?P<num>{_NUM}){_MULT_RE}\s+(?P<word>U\.?S\.?\s+dollars?|United\s+States\s+dollars?|euros?|Japanese\s+yen|"
    rf"Swiss\s+francs?|Chinese\s+(?:yuan|renminbi))\b", re.I)
_WORD_CODES = [(re.compile(r"dollar", re.I), "USD"), (re.compile(r"euro", re.I), "EUR"), (re.compile(r"yen", re.I), "JPY"),
               (re.compile(r"franc", re.I), "CHF"), (re.compile(r"yuan|renminbi", re.I), "CNY")]
_PRIOR_RE = re.compile(r"\(\s*(?:19|20)\d\d\s*[:\-–]|\b(?:19|20)\d\d\s*:\s*$|prior\s+year|previous\s+year|last\s+year", re.I)

SYMBOL = {"GBP": "£", "USD": "US$", "EUR": "€"}


def money(amount: float, ccy: str) -> str:
    """£5.2m / US$310k / €2,500 — rounded down, never up (hooks.short's rule), in the accounts' own currency."""
    text = hooks.short(amount).lstrip("£")
    sign = SYMBOL.get(ccy)
    return f"{sign}{text}" if sign else f"{ccy} {text}"


def amounts(sentence: str) -> list[dict]:
    """[{"amount", "ccy", "start", "end", "prior"}] for every money amount in a sentence, in order."""
    found = []
    for m in _MONEY_RE.finditer(sentence):
        raw = m.group("ccy").upper().replace(" ", "")
        ccy = _SYMBOLS.get(raw, _SYMBOLS.get(m.group("ccy"), raw))
        ccy = "CNY" if ccy == "RMB" else ccy
        found.append((m, ccy))
    for m in _MONEY_WORDS_RE.finditer(sentence):
        ccy = next(code for pattern, code in _WORD_CODES if pattern.search(m.group("word")))
        found.append((m, ccy))
    out = []
    for m, ccy in sorted(found, key=lambda x: x[0].start()):
        try:
            value = float(m.group("num").replace(",", ""))
        except ValueError:
            continue
        mult = (m.group("mult") or "").lower()
        value *= _MULT.get(mult, 1)
        before = sentence[max(0, m.start() - 16):m.start()]
        out.append({"amount": value, "ccy": ccy, "start": m.start(), "end": m.end(),
                    "prior": bool(_PRIOR_RE.search(before))})
    return out


# --- Sentences ---------------------------------------------------------------------------------------------------

# A sentence ends at ". " before a capital, a bracket or a numbered note heading ("creditors. 20.Other commitments").
_SENTENCE_END = re.compile(r"(?<=[.;])\s+(?=[A-Z(]|\d{1,2}\.\s?[A-Z])")
# A table row in layout text: a wide gap, then a figure ("Euro      567", "Turnover   3   45,123").
_TABULAR = re.compile(r"\S\s{3,}[(\-–]?[£$€]?\d")


def sentences(page: str) -> list[str]:
    """The prose sentences on a page: table rows and blank lines end a paragraph (a row is never read as prose)."""
    paragraphs, current = [], []
    for line in (page or "").split("\n"):
        if not line.strip() or _TABULAR.search(line):
            paragraphs.append(" ".join(current))
            current = []
        else:
            current.append(line)
    paragraphs.append(" ".join(current))
    out = []
    for paragraph in paragraphs:
        flat = " ".join(paragraph.split())
        out += [s.strip() for s in _SENTENCE_END.split(flat) if 20 <= len(s.strip()) <= 700]
    return out


def _codes(sentence: str) -> list[str]:
    """Foreign currencies named in a sentence (not sterling), in order, each once."""
    codes = [hooks._code_of(m) for m in hooks._CURRENCY_RE.finditer(sentence)]
    return list(dict.fromkeys(c for c in codes if c != "GBP"))


# Sentences that tie a currency to the business (not "transactions in foreign currencies are translated ...").
_TIED = re.compile(r"exposure|exposed|currency\s+risk|exchange\s+(?:rate\s+)?risk|denominated|principal(?:ly)?|"
                   r"mainly|primarily|predominantly|majority|significant\s+(?:portion|proportion|part)|"
                   r"purchases?\b|sales\b|invoiced|priced|paid\s+in|payments?\s+in|receipts?|income\s+in|suppliers?|"
                   r"customers?|hedg|forward|revenue\s+in|costs?\s+in|sourced", re.I)
_TRANSLATION_POLICY = re.compile(r"translated|retranslated|functional\s+(?:and\s+presentation\s+)?currency|"
                                 r"presentation\s+currency|closing\s+rate|average\s+rate|spot\s+rate", re.I)

_FORWARD_WORDS = re.compile(
    r"forward\s+(?:foreign\s+)?(?:exchange|currency|fx)\s+(?:contracts?|purchases?|sales?)|forward\s+contracts?|"
    r"(?:currency|fx|foreign\s+exchange)\s+forwards?|forward\s+(?:purchases?|cover)|"
    r"foreign\s+(?:exchange|currency)\s+contracts?|currency\s+(?:swaps?|options?)|"
    r"(?:fx|foreign\s+exchange|currency)\s+derivatives?", re.I)
_FAIR_VALUE_BEFORE = re.compile(r"fair\s+value|liabilit|\basset|carrying|valued\s+at|mark[- ]to[- ]market", re.I)
_GAIN_LOSS_BEFORE = re.compile(r"\b(?:gains?|loss(?:es)?|charged?|credit(?:ed)?)\b|recognised\s+in", re.I)
_GAIN_LOSS_OF = re.compile(r"(?:gains?|loss(?:es)?|profits?|credit|charge)\s+of\s*\(?\s*$", re.I)
_GAIN_LOSS_AFTER = re.compile(r"^\s*(?:\([^)]*\)\s*)?(?:gains?|loss(?:es)?)\b", re.I)
_BUY = re.compile(r"purchas|\bbuy|\bbought", re.I)
_SELL = re.compile(r"\bsell|\bsales?\b|\bsold\b", re.I)

_BALANCE_WORDS = re.compile(r"denominated\s+in|held\s+in\s+(?:foreign|[A-Z]|US|euro)|in\s+foreign\s+currenc|"
                            r"foreign\s+currency\s+(?:balances|denominated|debtors|creditors|cash|bank)", re.I)
_BALANCE_KIND = [(re.compile(r"debtor|receivable", re.I), "receivables"), (re.compile(r"creditor|payable", re.I), "payables"),
                 (re.compile(r"cash|bank\s+balances?|deposits?", re.I), "cash"),
                 (re.compile(r"borrowing|loans?\b|overdraft", re.I), "borrowings")]

_SENSITIVITY = re.compile(r"(\d{1,2}(?:\.\d+)?)\s?(?:%|per\s?cent)", re.I)
_MOVE_WORDS = re.compile(r"strengthen|weaken|appreciat|depreciat|increase|decrease|\brise\b|\bfall\b|movement|change", re.I)
_EFFECT_WORDS = re.compile(r"profit|loss|equity|result|income|earnings|reserves", re.I)
_STERLING = re.compile(r"sterling|\bpound|\bGBP\b|exchange\s+rates?", re.I)


def _negated(sentence: str, start: int) -> bool:
    return bool(incumbent._NEGATED_BEFORE.search(sentence[max(0, start - 60):start]))


# Contracts or a fair value under this are too small to open a call on (and usually a misread).
MIN_FORWARD_AMOUNT = 5_000
_PNL_EFFECT = re.compile(r"taken\s+to\s+the|recognised\s+in\s+(?:the\s+)?(?:profit|statement|income)|"
                         r"(?:credited|charged)\s+to|(?:fair\s+value\s+)?(?:profit|gain|loss)\s+on\s+(?:the\s+)?"
                         r"(?:forward|foreign|derivative|revaluation)", re.I)
_NUMBER_TOKEN = re.compile(r"(?<![\w.])\(?[£$€]?\d[\d,]*(?:\.\d+)?\)?(?![\w])")
# Dates ("29/12/2025"), exchange rates ("at a rate of 1.338116") and years: figures, but not amounts.
_NOT_AMOUNTS = re.compile(r"\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b|\b\d+\.\d{3,}\b|\b(?:19|20)\d\d\b")
_THESE_CONTRACTS = re.compile(r"\b(?:these|the|such|open|outstanding)\s+(?:forward\s+)?contracts?\b|"
                             r"\bcontracts?\s+(?:outstanding|in\s+place|open)\b", re.I)


def _in_brackets_about_another_year(sentence: str, start: int) -> bool:
    """An amount inside "(2024: £3.1m)" / "(At 31 December 2024, there were … €2.4m)": last year's figure."""
    opened = sentence.rfind("(", 0, start)
    if opened < 0 or ")" in sentence[opened:start]:
        return False
    return bool(re.search(r"(?:19|20)\d\d|prior|previous|last\s+year|comparative", sentence[opened:start], re.I))


def _forward_items(sentence: str, page: int, follows_forward: bool = False) -> list[dict]:
    """
    Forward contracts' sizes in a sentence that names them — or, right after one that does, says "these contracts"
    ("The company enters into forward contracts … At the year end it had outstanding contracts of $1.2m").
    """
    m = _FORWARD_WORDS.search(sentence) or (_THESE_CONTRACTS.search(sentence) if follows_forward else None)
    if not m or _negated(sentence, m.start()) or incumbent._POLICY_DEFINITION.search(sentence):
        return []
    if _PNL_EFFECT.search(sentence):
        return []   # "the fair value profit … taken to the statement of comprehensive income": a P&L effect, not a size
    if len(_NUMBER_TOKEN.findall(_NOT_AMOUNTS.sub(" ", sentence))) > 6:
        return []   # table rows run together (OCR / layout): their figures belong to other lines
    if _FORWARD_WORDS.search(sentence) and not incumbent._EXPLICIT_FX_FORWARD.search(m.group(0)) and (
            not incumbent._FX_CONTEXT.search(sentence) or incumbent._NON_FX_FORWARD.search(sentence)):
        return []   # a bare "forward contracts" for freight or materials
    direction = "buy" if _BUY.search(sentence) and not _SELL.search(sentence) else \
        "sell" if _SELL.search(sentence) and not _BUY.search(sentence) else ""
    items: list[dict] = []
    for a in amounts(sentence):
        if a["end"] < m.start() - 100:
            continue   # well before the contracts are named: another fact run into the sentence
        before = sentence[max(0, a["start"] - 120):a["start"]]
        clause = re.split(r"\band\b|[;,]|\.\s", sentence[max(0, a["start"] - 200):a["start"]])[-1]
        if (_GAIN_LOSS_OF.search(sentence[max(0, a["start"] - 30):a["start"]]) and not re.search(r"fair\s+value", clause, re.I)
                and not (a["prior"] or _in_brackets_about_another_year(sentence, a["start"]))):
            continue   # "... and the change in value ... is a gain of £498,116": what they made, not their value
                       # ("the fair value of the contracts ... was a gain of £530,752" is their value: kept)
        if (_GAIN_LOSS_BEFORE.search(before) and not _FAIR_VALUE_BEFORE.search(before)) or \
                _GAIN_LOSS_AFTER.search(sentence[a["end"]:a["end"] + 30]):
            continue   # a gain or loss on the contracts ("a loss of £120,000 on …", "£120,000 loss"), not their size
        what = "fair value" if _FAIR_VALUE_BEFORE.search(before) else "contracts"
        if a["prior"] or _in_brackets_about_another_year(sentence, a["start"]):
            same = next((i for i in reversed(items) if i["what"] == what and i.get("prior") is None), None)
            if same:
                same["prior"] = a["amount"]
            continue
        if a["amount"] < MIN_FORWARD_AMOUNT:
            continue
        items.append({"what": what, "amount": a["amount"], "ccy": a["ccy"], "direction": direction, "prior": None,
                      "sentence": hooks._sentence(sentence, a["start"], a["end"], limit=320), "page": page})
    return items[:2]


def _balance_items(sentence: str, page: int) -> list[dict]:
    if not _BALANCE_WORDS.search(sentence) or _TRANSLATION_POLICY.search(sentence):
        return []
    codes = _codes(sentence)
    kind = next((k for pattern, k in _BALANCE_KIND if pattern.search(sentence)), "")
    out = []
    for a in amounts(sentence):
        if a["prior"] or a["amount"] < 1_000:
            continue
        out.append({"what": kind, "amount": a["amount"], "ccy": a["ccy"],
                    "in": codes[0] if codes else ("" if a["ccy"] == "GBP" else a["ccy"]),
                    "sentence": hooks._sentence(sentence, a["start"], a["end"], limit=320), "page": page})
        break
    return out


_FX_MOVE = re.compile(r"strengthen|weaken|appreciat|depreciat|(?:exchange\s+rates?|sterling|currenc\w*|"
                      r"pound|dollar|euro)\W+(?:\w+\W+){0,4}?(?:movement|change|increase|decrease|rise|fall|move)|"
                      r"(?:movement|change|increase|decrease|rise|fall|move)\w*\s+(?:\w+\s+){0,3}?in\s+(?:the\s+)?"
                      r"(?:exchange\s+rates?|sterling|value\s+of\s+sterling|currenc)", re.I)
_GROWTH = re.compile(r"\b(?:increased|grew|rose|decreased|fell|up|down)\s+(?:by\s+)?(?:\d{1,3}(?:\.\d+)?\s?%)\s+to\b|"
                     r"\bgrowth\b", re.I)   # "The result was a growth in ACV of 12%" (FundApps): not a currency move


def _sensitivity_items(sentence: str, page: int) -> list[dict]:
    pct = _SENSITIVITY.search(sentence)
    if not pct or not _FX_MOVE.search(sentence) or _GROWTH.search(sentence) or not _EFFECT_WORDS.search(sentence):
        return []   # "revenue increased by 25% to €157m" is growth, not a currency move's effect
    codes = _codes(sentence)
    if not codes and not _STERLING.search(sentence):
        return []
    found = [a for a in amounts(sentence) if not a["prior"] and a["amount"] >= 1_000]
    if not found:
        return []
    a = found[0]
    return [{"pct": float(pct.group(1)), "codes": codes, "amount": a["amount"], "ccy": a["ccy"],
             "sentence": hooks._sentence(sentence, a["start"], a["end"], limit=320), "page": page}]


# --- Tables (PDF layout text / a tagged filing laid out as rows) ---------------------------------------------------

_THOUSANDS = re.compile(r"£\s*['’`]?\s*000|£\s*k\b|£\s*thousands?", re.I)
_MILLIONS = re.compile(r"£\s*['’`]?\s*m\b|£\s*millions?", re.I)
_CELL = re.compile(r"\(?-?\d{1,3}(?:,\d{3})+(?:\.\d+)?\)?|\(?-?\d+(?:\.\d+)?\)?")
_YEAR = re.compile(r"(?:19|20)\d\d")
_FORWARD_ROW = re.compile(r"^\s*((?:Forward\s+)?(?:foreign\s+)?(?:exchange|currency)\s+(?:forward\s+)?contracts?|"
                          r"(?:Derivative\s+)?forward\s+contracts?|"
                          r"Forward\s+(?:foreign\s+)?(?:exchange|currency)\s+contracts?|Currency\s+forwards?|"
                          r"Foreign\s+exchange\s+forwards?|Derivative\s+financial\s+instruments?\s*[-–—(]\s*"
                          r"(?:foreign\s+exchange|currency)[^\n]{0,30}?)\s+(.*)$", re.I | re.M)
_PROFILE_HEADING = re.compile(r"currency\s+profile|denominated\s+in\s+the\s+following\s+currencies|"
                              r"(?:analysed|analysis)\s+by\s+currency|by\s+currency\s+(?:of\s+denomination)?|"
                              r"foreign\s+currency\s+(?:denominated\s+)?(?:balances|exposures?)", re.I)
_PROFILE_ROW = re.compile(r"^\s*(US\s+dollars?|U\.S\.\s+dollars?|Euros?|Japanese\s+yen|Swiss\s+francs?|"
                          r"Chinese\s+(?:yuan|renminbi)|Canadian\s+dollars?|Australian\s+dollars?|Hong\s+Kong\s+dollars?|"
                          r"Swedish\s+kron(?:a|or)|Norwegian\s+kron(?:e|er)|Danish\s+kron(?:e|er)|Polish\s+zloty|"
                          r"Indian\s+rupees?|South\s+African\s+rand|Singapore\s+dollars?|New\s+Zealand\s+dollars?|"
                          r"(?:USD|EUR|CNY|RMB|JPY|CHF|SEK|NOK|DKK|PLN|CAD|AUD|NZD|HKD|SGD|INR|ZAR|AED))\b(.*)$",
                          re.I | re.M)


def _scale_near(page: str, at: int, after: int = 0) -> float:
    """
    The £'000 / £m heading nearest above a table row (within the 2,500 characters before it, or the `after`
    characters following, a column heading under the table's title), else £1.
    """
    window = page[max(0, at - 2500):at + after]
    marks = [(m.end(), 1_000.0) for m in _THOUSANDS.finditer(window)] + \
            [(m.end(), 1_000_000.0) for m in _MILLIONS.finditer(window)]
    return max(marks)[1] if marks else 1.0


def _cells(rest: str) -> list[float]:
    """The figures in a table row's cells: years and "note 21" left out, and a leading note-number column too."""
    rest = re.sub(r"\(?\bnotes?\s*\d+\)?", " ", rest, flags=re.I)
    values = []
    for token in _CELL.findall(rest):
        if _YEAR.fullmatch(token.strip("()-")):
            continue
        negative = token.startswith(("(", "-"))
        try:
            value = float(re.sub(r"[^\d.]", "", token))
        except ValueError:
            continue
        values.append(-value if negative else value)
    first = _CELL.findall(rest)[:1]
    if len(values) > 2 and first and re.fullmatch(r"\d{1,2}", first[0]):
        values = values[1:]   # "Forward contracts   21   12,345   10,000": 21 is the note
    return values


def _row_text(line: str) -> str:
    return " ".join(line.split())[:200]


_ROW_GAIN_LOSS = re.compile(r"(?:gains?|loss(?:es)?|profit|movement|charge|credit)(?:\s+on)?(?:\s+derivative)?\s*$",
                            re.I)


_COLUMN = re.compile(r"\(?-?\d[\d,]*(?:\.\d+)?\)?|(?<!\S)[-–—](?!\S)")


def _row_columns(rest: str) -> int:
    """How many columns a table row has, dashes ("nil") included."""
    return len(_COLUMN.findall(re.sub(r"\(?\bnotes?\s*\d+\)?", " ", rest, flags=re.I)))


def forward_recheck(line: str, evidence: str) -> Optional[tuple[str, str]]:
    """
    (today's line, why) when today's rules read a stored forward size's evidence differently — a table row that
    isn't a size, or a sentence whose "gain of £498,116" sat beside the fair value (A D Burs: the £125k fair value
    stays, the gain goes) — or None when the stored line stands. For rows already listed (filings.tidy).
    """
    quoted = re.findall(r'"([^"]+)"', evidence or "")
    if not quoted:
        return None
    rows = [q for q in quoted if _FORWARD_ROW.match(q)]
    bad_rows = [(q, forward_evidence_doubtful(f'"{q}"')) for q in rows]
    bad_rows = [(q, why) for q, why in bad_rows if why]
    sentences = [q for q in quoted if q not in rows]
    gain_loss = any(re.search(r"(?:gains?|loss(?:es)?|profits?)\s+of\b", q, re.I) for q in sentences)
    if not bad_rows and not gain_loss:
        return None
    if bad_rows and not sentences:
        return "", bad_rows[0][1]
    # a doubtful row goes on its own: a sound sentence beside it stays (S.A.V.: "outstanding … forward contracts …
    # was £1,146,173 (2024: £2,927,783)" kept, the table row "£11k" dropped)
    items: list[dict] = []
    for q in sentences:
        items += _forward_items(q.lstrip("…"), 0, follows_forward=True)
    for q in rows:
        if q not in dict(bad_rows):
            items += _forward_rows(q, 0)
    new = "; ".join(dict.fromkeys(_forward_line(x) for x in items[:2]))
    new = new[:1].upper() + new[1:]
    why = bad_rows[0][1] if bad_rows else "a gain or loss on the contracts, not their size"
    return None if new == line else (new, why)


def forward_evidence_doubtful(evidence: str) -> str:
    """
    Why a forward size kept from an earlier reading isn't one by today's rules ('' when it still stands): a table
    row with more columns than this year and last, a gains/losses row, or a sentence about a gain or loss on the
    contracts. For rows already on a list (filings.tidy), without reading the accounts again.
    """
    quoted = re.search(r'"([^"]+)"', evidence or "")
    text = quoted.group(1) if quoted else ""
    if not text:
        return ""
    if _PNL_EFFECT.search(text):
        return "a gain or loss on the contracts, not their size"
    row = _FORWARD_ROW.match(text)
    if row:
        rest = row.group(2)
        if re.match(r"\s*\(?\s*(?:gains?|loss(?:es)?|profits?)\b", rest, re.I):
            return "the gains/losses line, not the contracts"
        if len([v for v in _cells(rest) if abs(v) > 0]) > 2 or _row_columns(rest) > 3:
            return "a table row with more columns than this year and last: which is the size is unclear"
    return ""


def _forward_rows(page: str, number: int) -> list[dict]:
    out = []
    for m in _FORWARD_ROW.finditer(page):
        rest = m.group(2)
        if len(re.findall(r"[A-Za-z]{3,}", rest)) > 2:
            continue   # prose, not a table row
        if re.match(r"\s*\(?\s*(?:gains?|loss(?:es)?|profits?)\b", rest, re.I):
            continue   # "Forward currency contracts losses/(gains) 7,127": the P&L line, not the contracts
        before = page[max(0, m.start() - 60):m.start()].rstrip()
        if _ROW_GAIN_LOSS.search(before.split("\n")[-1]):
            continue   # "Loss on derivative ⏎ forward contracts (1,984)": the P&L line, not the contracts
        if not re.match(r"\s*(?:foreign|exchange|currency|forward\s+(?:foreign|exchange|currency))", m.group(1), re.I) \
                and not re.search(r"forward\s+(?:foreign\s+)?(?:exchange|currency)|currency\s+forwards?", page, re.I):
            continue   # a bare "forward contracts" row on a page that never ties them to currency
        values = [v for v in _cells(rest) if abs(v) > 0]
        if not values or len(values) > 2 or _row_columns(rest) > 3:
            continue   # more columns than a note, this year and last ("49 464 59,476 48,690", "35 - 64,856 53,872":
                       # assets, liabilities, notionals): which is the size is unclear
        scale = _scale_near(page, m.start())
        amount = abs(values[0]) * scale
        if amount < MIN_FORWARD_AMOUNT:
            continue
        out.append({"what": "table", "amount": amount, "ccy": "GBP", "direction": "",
                    "prior": abs(values[1]) * scale if len(values) > 1 else None,
                    "sentence": _row_text(m.group(0)), "page": number})
        break
    return out


_HEDGE_RESERVE_ROW = re.compile(r"^\s*((?:Cash\s*flow\s+)?hedg(?:e|ing)\s+reserve)\s+(.*)$", re.I | re.M)
_INTEREST_HEDGE = re.compile(r"interest\s+rate\s+(?:swaps?|caps?|collars?|hedg|derivatives?)", re.I)


def _hedge_reserve_rows(page: str, number: int, document: str) -> list[dict]:
    """
    "Hedging reserve 20 710,411 (537,081)": the fair value of the open cash-flow hedges — a size for the forward
    book when the accounts hedge currency with forwards and nothing else (no interest rate swaps).
    """
    if _INTEREST_HEDGE.search(document) or not re.search(
            r"forward\s+(?:foreign\s+)?(?:exchange|currency)|currency\s+forwards?|foreign\s+exchange\s+contracts?",
            document, re.I):
        return []
    for m in _HEDGE_RESERVE_ROW.finditer(page):
        rest = m.group(2)
        if len(re.findall(r"[A-Za-z]{3,}", rest)) > 1:
            continue
        values = [v for v in _cells(rest) if abs(v) > 0]
        if not values:
            continue
        scale = _scale_near(page, m.start())
        amount = abs(values[0]) * scale
        if amount < MIN_FORWARD_AMOUNT:
            continue
        return [{"what": "hedge reserve", "amount": amount, "ccy": "GBP", "direction": "",
                 "prior": abs(values[1]) * scale if len(values) > 1 else None,
                 "sentence": _row_text(m.group(0)), "page": number}]
    return []


def _profile_rows(page: str, number: int) -> list[dict]:
    heading = _PROFILE_HEADING.search(page)
    if not heading:
        return []
    block_start = heading.end()
    block = "\n".join(page[block_start:].split("\n")[:30])
    first_row = _PROFILE_ROW.search(block)
    scale = _scale_near(page, block_start, after=first_row.start() if first_row else 0)
    out = []
    for m in _PROFILE_ROW.finditer(block):
        rest = m.group(2)
        if len(re.findall(r"[A-Za-z]{3,}", rest)) > 2:
            continue
        values = [v for v in _cells(rest) if abs(v) > 0]
        codes = _codes(m.group(1)) or [m.group(1).upper()[:3].replace("RMB", "CNY")]
        if values and codes and codes[0] != "GBP" and abs(values[0]) * scale >= 1_000:
            out.append({"what": "currency profile", "amount": abs(values[0]) * scale, "ccy": "GBP", "in": codes[0],
                        "sentence": _row_text(m.group(0)), "page": number})
    return out[:6]


# --- Reading a document ----------------------------------------------------------------------------------------------

# Wording that makes a currency the business's own: its principal exposure, what it buys or sells in.
_STRONG = re.compile(r"principal|exposure|exposed|mainly|primarily|predominantly|majority|invoiced|denominated|"
                     r"purchases?\s+(?:are|were)?\s*(?:made|priced|invoiced)?\s*in|sales\s+(?:are|were)?\s*"
                     r"(?:made|priced|invoiced)?\s*in", re.I)


# --- Discovery signals (Nov 2026): accounts kept in another currency, subsidiaries abroad, foreign-currency loans ----

# "The functional and presentation currency of the company is the US dollar": a UK company run in another currency
# pays its UK wages, rent and tax in pounds out of foreign-currency income — it converts every month. Pounds sterling
# (the usual statement) doesn't count.
_OWN_CURRENCY = re.compile(
    r"(?:functional|presentation|presentational|reporting)\s+(?:and\s+(?:functional|presentation|presentational)\s+)?"
    r"currenc(?:y|ies)\s+(?:of\s+the\s+(?:company|group|entity)\s+)?(?:is|are|has\s+been)\s+(?:the\s+)?"
    r"(U\.?S\.?\s+dollars?|United\s+States\s+dollars?|US\$|USD|euros?|EUR|Swiss\s+francs?|CHF|Japanese\s+yen|JPY|"
    r"Swedish\s+kron(?:a|or)|SEK|Norwegian\s+kron(?:e|er)|NOK|Danish\s+kron(?:e|er)|DKK|Canadian\s+dollars?|CAD|"
    r"Australian\s+dollars?|AUD|Chinese\s+renminbi|renminbi|RMB|CNY|Hong\s+Kong\s+dollars?|HKD|Singapore\s+dollars?|SGD)",
    re.I)
_OWN_CODES = [(r"U\.?S|United\s+States|USD|^\$|US\$", "USD"), (r"euro|EUR", "EUR"), (r"Swiss|CHF", "CHF"), (r"yen|JPY", "JPY"),
              (r"Swedish|SEK", "SEK"), (r"Norwegian|NOK", "NOK"), (r"Danish|DKK", "DKK"), (r"Canadian|CAD", "CAD"),
              (r"Australian|AUD", "AUD"), (r"renminbi|RMB|CNY", "CNY"), (r"Hong\s+Kong|HKD", "HKD"),
              (r"Singapore|SGD", "SGD")]


def _own_currency_items(sentence: str, page: int) -> list[dict]:
    m = _OWN_CURRENCY.search(sentence)
    if not m:
        return []
    word = m.group(1)
    code = next((c for pattern, c in _OWN_CODES if re.search(pattern, word, re.I)), "")
    kind = "functional" if re.search(r"functional", m.group(0), re.I) and not re.search(r"presentation", m.group(0), re.I) \
        else "presentation"
    return [{"code": code, "kind": kind, "sentence": hooks._sentence(sentence, m.start(), m.end(), limit=320),
             "page": page}] if code else []


# Subsidiaries abroad: a UK parent funding and trading with foreign subsidiaries moves money across currencies. From
# the subsidiaries note (its table rows: "Acme GmbH  Germany  100%  Ordinary") and sentences ("a subsidiary
# incorporated in the Netherlands") — never the parent's or ultimate controlling party's country.
_SUBS_HEAD = re.compile(r"subsidiar(?:y|ies)|group\s+undertakings|investments?\s+in\s+(?:group|subsidiar)", re.I)
_NOT_SUBS = re.compile(r"ultimate|parent\s+(?:company|undertaking|entity)|controlling\s+party|immediate\s+parent|"
                       r"holding\s+company\s+(?:is|of)|branch(?:es)?\b|associate|joint\s+venture", re.I)
_ENTITY_SUFFIX = re.compile(r"\b(?:GmbH|S\.A\.S?\.?|SAS|S\.r\.l\.?|S\.R\.L\.?|SRL|S\.p\.A\.?|B\.V\.?|BV|N\.V\.?|NV|"
                            r"Inc\.?|LLC|L\.L\.C\.|Corp(?:oration)?\b|Pty\b|Ltda|A/S|ApS|Oy\b|AG\b|Sp\.?\s?z\s?o\.?\s?o\.?|"
                            r"s\.r\.o\.|Kft|SARL|S\.L\.U?|SLU|K\.K\.|Pte\b|Sdn\.?\s+Bhd|Co\.,?\s+Ltd|Private\s+Limited|"
                            r"GmbH\s*&\s*Co\.?\s*KG|Limitada|S\.A\.)", re.I)
_SUB_ROW_HINT = re.compile(r"\d{1,3}(?:\.\d+)?\s?%|\bordinary\b|incorporated|registered|country\s+of", re.I)
_SKIP_COUNTRIES = {"US", "PRC", "AMERICA", "KOREA", "UAE", "DUBAI"}   # ambiguous as words, or covered by a longer name
_COUNTRY_NAMES = sorted((c for c in hooks.COUNTRY_CURRENCY if c not in _SKIP_COUNTRIES), key=len, reverse=True)
_COUNTRY_RE = re.compile(r"(?<![A-Za-z])(" + "|".join(re.escape(c) for c in _COUNTRY_NAMES) + r")(?![A-Za-z])", re.I)
_INCORPORATED_IN = re.compile(r"(?:incorporated|registered|based|operating|located|domiciled)\s+in\s+(?:the\s+)?$", re.I)


def _country_item(match: "re.Match", line: str, page: int) -> dict:
    name = " ".join(match.group(1).split())
    code = hooks.COUNTRY_CURRENCY.get(name.upper(), "")
    name = re.sub(r"^the\s+", "", name, flags=re.I)
    return {"code": code, "country": name.title() if name.upper() != name or len(name) > 4 else name,
            "sentence": hooks._sentence(line, match.start(), match.end(), limit=240), "page": page}


def subsidiaries_abroad(page: str, number: int) -> list[dict]:
    """Countries (with their currency) where the accounts place a subsidiary, first seen first."""
    found: list[dict] = []
    lines = page.split("\n")
    window = 0
    for line in lines:
        if _SUBS_HEAD.search(line) and not _NOT_SUBS.search(line):
            window = 40
            for s in sentences(line):   # "a subsidiary incorporated in Germany" in a sentence of its own
                for m in _COUNTRY_RE.finditer(s):
                    if _INCORPORATED_IN.search(s[:m.start()][-40:]) and not _NOT_SUBS.search(s):
                        found.append(_country_item(m, s, number))
        elif window:
            window -= 1
            if _NOT_SUBS.search(line) or not (_ENTITY_SUFFIX.search(line) or _SUB_ROW_HINT.search(line)):
                continue
            for m in _COUNTRY_RE.finditer(line):
                found.append(_country_item(m, line, number))
    out, seen = [], set()
    for item in found:
        key = item["country"].upper()
        if item["code"] and key not in seen:
            seen.add(key)
            out.append(item)
    return out[:8]


# Expanding abroad (16 Dec 2026, Zac's predictive brief: "identify the commercial event that creates the FX requirement,
# rather than waiting for the FX requirement to appear in the accounts"): the accounts saying the company has just set
# up abroad or means to — "during the year the company incorporated a new subsidiary in Germany", "opened its first
# office in the US", "expanded into the Netherlands", "plans to open a warehouse in Spain". A sentence of its own with
# its page; a setup described as old (a year before 2023), closed or sold, or "no plans" is never read as one.
_X_VERB = (r"(?:incorporat(?:ed|ion\s+of)|establish(?:ed|ment\s+of)|set\s+up|formed|form(?:ation)?\s+of|opened|opening\s+of|"
           r"launch(?:ed)?|creat(?:ed|ion\s+of)|registered|acquired|started)")
_X_NOUN = (r"(?:(?:a|an|its|our|two|three|the)\s+)?(?:new\s+|first\s+|second\s+|overseas\s+|international\s+|own\s+|"
           r"wholly[- ]owned\s+|local\s+)*(?:trading\s+|sales\s+|operating\s+)?(?:subsidiar(?:y|ies)|office|offices|branch|"
           r"entity|entities|company|business|operations?|warehouse|distribution\s+(?:centre|center|hub)|site|facility|"
           r"showroom|hub|factory|plant)")
# the place is the first "in" after the setup: "a warehouse in Leeds, serving customers in France" is a Leeds warehouse
_X_GAP = r"(?:(?!\b(?:in|into)\b)[^.;])"
_X_SETUP = re.compile(_X_VERB + r"\s+(?:" + _X_GAP + r"{0,60}?\s)?" + _X_NOUN + r"\b" + _X_GAP + r"{0,90}?\b(?:in|into)\s+(?:the\s+)?$",
                      re.I)
_X_ENTER = re.compile(r"(?:expan(?:ded|sion|ding)|entered|entry|launched|moved)\s+(?:" + _X_GAP + r"{0,50}?\s)?(?:in|into)\s+(?:the\s+)?$"
                      r"|(?:entered|entry\s+into)\s+(?:the\s+)?$", re.I)
# "Acme Polska Sp. z o.o. has been set up in a special economic zone in Poland" (new by its tense), "Acme Inc was
# incorporated in the US during the year" (needs a sign it's recent, like any other)
_X_PASSIVE = re.compile(r"\b(?:(?P<new>has|have)\s+(?:recently\s+|now\s+)?been|was|were)\s+(?:set\s+up|incorporated|established|"
                        r"formed|registered|opened|launched)\b[^.;]{0,80}?\b(?:in|into)\s+(?:the\s+)?$", re.I)
# "the acquisition of Topas GmbH in Germany", "acquired the entire share capital of Acme B.V., based in the Netherlands"
_X_BOUGHT = re.compile(r"\b(?:acquisition\s+of|acquired|purchase\s+of|bought)\s+(?:(?:the\s+)?(?:whole|entire|100%)\s+(?:of\s+)?"
                       r"(?:the\s+)?(?:issued\s+)?(?:share\s+capital|shares)\s+(?:of\s+|in\s+))?(?-i:[A-Z])[^.;]{0,60}?(?:"
                       + _ENTITY_SUFFIX.pattern + r")[^.;]{0,40}?\b(?:in|based\s+in)\s+(?:the\s+)?$", re.I)
_X_PLAN = re.compile(r"\b(?:plans?|planning|intends?|intention|expects?|will|is\s+due|are\s+due|looking|aims?|ambition)\s+"
                     r"(?:to\s+)?(?:\w+\s+){0,3}?(?:open|establish|set\s+up|launch|expand|enter|incorporate)\b", re.I)
_X_RECENT = re.compile(r"during\s+the\s+(?:year|period)|in\s+the\s+(?:year|period)|this\s+year|since\s+the\s+(?:year|period)"
                       r"\s+end|after\s+the\s+(?:year|period)\s+end|post[- ]balance[- ]sheet|subsequent(?:ly)?\s+to|"
                       r"recent(?:ly)?|\bnew(?:ly)?\b|\bfirst\b|\b20(?:2[3-9]|3\d)\b", re.I)
_X_NOT = re.compile(r"\bno\s+(?:current\s+)?plans?\b|\bnot\s+(?:currently\s+)?(?:plan|intend|expect)|\bclos(?:ed|ure|ing)\b|"
                    r"\bdispos(?:ed|al)\b|\bsold\b|\bdissol(?:ved|ution)\b|struck\s+off|liquidat|\bceased?\b|wound\s+up|"
                    r"\bexit(?:ed|ing)?\b|\bwithdr[ae]w|accounting\s+polic|are\s+entities\s+controlled|(?:be|been|was|were)\s+acquired\s+by|"
                    r"\btranslated\b", re.I)
_X_COUNTRIES = sorted((c for c in hooks.COUNTRY_CURRENCY if c not in {"US", "AMERICA"}), key=len, reverse=True)
_X_COUNTRY = re.compile(r"(?<![A-Za-z])(" + "|".join(re.escape(c) for c in _X_COUNTRIES) + r"|North\s+America)(?![A-Za-z])"
                        r"|(?<![A-Za-z])(US|U\.S\.(?:A\.)?)(?![A-Za-z])", re.I)


def _expansion_country(m: "re.Match") -> tuple[str, str]:
    if m.group(2):   # "US" — only in capitals, never the word "us"
        return ("United States", "USD") if m.group(2).isupper() or "." in m.group(2) else ("", "")
    name = " ".join(m.group(1).split())
    if name.upper() == "NORTH AMERICA":
        return "North America", "USD"
    code = hooks.COUNTRY_CURRENCY.get(name.upper(), "")
    name = re.sub(r"^the\s+", "", name, flags=re.I)
    return (name.title() if name.upper() != name or len(name) > 4 else name), code


# "launched" counts only when the company is what launched ("the Group launched in Spain"), not "the format launched in
# France on TF1" or "the brand launched nationally in Japan" — a licence or a product sold there, not a move abroad
_X_SELF = re.compile(r"\b(?:we|the\s+(?:company|group|business)|company|group)\s+(?:(?:has|have|had|also|successfully|recently|then)\s+)*$", re.I)


# what grew there is a scheme or a product, not the company's presence (the hourly scan's first day, 16 Dec 2026)
_X_NOT_A_MOVE = re.compile(r"\b(?:programmes?|programs?|initiatives?|schemes?|projects?|sustainab\w*|charit\w*|communit\w*|"
                           r"partnerships?|range|product\s+(?:range|offering))\b", re.I)


def expansion_items(sentence: str, page: int) -> list[dict]:
    """[{country, code, what, sentence, page}]: where the sentence says the company has just set up abroad or plans to."""
    if _X_NOT.search(sentence):
        return []
    years = [int(y) for y in re.findall(r"\b(?:19|20)\d\d\b", sentence)]
    if years and max(years) < 2023:
        return []
    plan = _X_PLAN.search(sentence)
    out = []
    for m in _X_COUNTRY.finditer(sentence):
        country, code = _expansion_country(m)
        if not code or code == "GBP":
            continue
        before = sentence[max(0, m.start() - 200):m.start()]
        setup, enter = _X_SETUP.search(before), _X_ENTER.search(before)
        if enter and re.match(r"launched", enter.group(0), re.I) and not _X_SELF.search(before[:enter.start()]):
            enter = None   # a show, product or brand launched there, not the company itself (first live run, 16 Dec 2026)
        if enter and _X_NOT_A_MOVE.search(enter.group(0)):
            enter = None   # "the expansion of our farm sustainability programme in India": a scheme grew there, the company didn't move
        passive, bought = _X_PASSIVE.search(before), _X_BOUGHT.search(before)
        planned = plan and plan.end() <= m.start() and m.start() - plan.end() < 120 \
            and re.search(r"\b(?:in|into)\s+(?:the\s+)?$", before, re.I)
        if planned:
            what = "plans to set up there"
        elif passive and not (setup or enter) and (passive.group("new") or _X_RECENT.search(sentence)):
            what = "new subsidiary"
        elif bought and not setup and _X_RECENT.search(sentence):
            what = "bought a business there"
        elif not (setup or enter) or not _X_RECENT.search(sentence):
            continue
        elif setup and re.match(r"acquired", setup.group(0), re.I):
            what = "bought a business there"
        elif setup:
            words = setup.group(0)
            what = ("new subsidiary" if re.search(r"subsidiar|entit|company|business", words, re.I)
                    else "new operations" if re.search(r"operation", words, re.I) and not re.search(
                        r"office|branch|warehouse|distribution|site|facility|showroom|hub|factory|plant", words, re.I)
                    else "new office or site")
        else:
            what = "entered the market"
        out.append({"country": country, "code": code, "what": what,
                    "sentence": hooks._sentence(sentence, m.start(), m.end(), limit=320), "page": page})
    return out


# Borrowings in another currency ("a US$20m term loan", "€15m revolving credit facility", "loans denominated in euros").
_LOAN_WORDS = re.compile(r"term\s+loans?|revolving\s+(?:credit\s+)?facilit|\bRCF\b|loan\s+notes?|bank\s+loans?|borrowings?|"
                         r"credit\s+facilit|overdraft", re.I)


def _borrowing_items(sentence: str, page: int) -> list[dict]:
    if not _LOAN_WORDS.search(sentence) or _TRANSLATION_POLICY.search(sentence):
        return []
    codes = _codes(sentence)
    for a in amounts(sentence):
        if a["prior"] or a["amount"] < 100_000:
            continue
        if a["ccy"] != "GBP":
            return [{"amount": a["amount"], "ccy": a["ccy"],
                     "sentence": hooks._sentence(sentence, a["start"], a["end"], limit=320), "page": page}]
    foreign = [c for c in codes if c != "GBP"]
    if foreign and re.search(r"denominated\s+in|drawn\s+in|held\s+in|repayable\s+in", sentence, re.I):
        return [{"amount": 0, "ccy": foreign[0], "sentence": hooks._sentence(sentence, 0, 0, limit=320), "page": page}]
    return []


def read(pages: list[str], numbers: Optional[list[int]] = None, table_pages: Optional[list[str]] = None) -> dict:
    """
    The fx_* facts from an accounts document's text, one string per page; `numbers` the pages' numbers (default
    1, 2, …; 0 = no page, a tagged filing). Table rows are read from `table_pages` when given (a tagged filing laid
    out as rows by accounts.ixbrl_table_text), else from the pages. Only the first few of each kind are kept.
    """
    numbers = numbers if numbers is not None else list(range(1, len(pages) + 1))
    currencies: dict[str, dict] = {}
    forwards: list[dict] = []
    balances: list[dict] = []
    sensitivity: list[dict] = []
    own: list[dict] = []
    loans: list[dict] = []
    expanding: list[dict] = []
    for page, number in zip(pages, numbers):
        follows_forward = False
        for s in sentences(page):
            if len(expanding) < 6:
                seen = {(x["country"], x["what"]) for x in expanding}
                expanding += [x for x in expansion_items(s, number) if (x["country"], x["what"]) not in seen]
            if not own:
                own += _own_currency_items(s, number)
            if len(loans) < 2:
                loans += _borrowing_items(s, number)
            codes = _codes(s)
            if codes and _TIED.search(s) and not _TRANSLATION_POLICY.search(s):
                buys, sells = hooks._direction(s)
                strength = 2 if _STRONG.search(s) else 1
                for code in codes:
                    entry = currencies.setdefault(code, {"code": code, "count": 0, "buys": False, "sells": False,
                                                          "sentence": "", "page": number, "strength": 0})
                    entry["count"] += strength
                    entry["buys"] |= buys
                    entry["sells"] |= sells
                    if (strength, -len(s)) > (entry["strength"], -len(entry["sentence"] or s * 2)):
                        entry.update(sentence=hooks._sentence(s, 0, 0, limit=320), page=number, strength=strength)
            if len(forwards) < 4:
                forwards += _forward_items(s, number, follows_forward)
            follows_forward = bool(_FORWARD_WORDS.search(s))
            if len(balances) < 4:
                balances += _balance_items(s, number)
            if len(sensitivity) < 3:
                sensitivity += _sensitivity_items(s, number)
    tables = table_pages if table_pages is not None else pages
    document = "\n".join(tables)
    abroad: list[dict] = []
    for page, number in zip(tables, numbers):
        if len(abroad) < 8:
            seen = {a["country"].upper() for a in abroad}
            abroad += [a for a in subsidiaries_abroad(page, number) if a["country"].upper() not in seen]
        if not any(f["what"] == "table" for f in forwards):
            forwards += _forward_rows(page, number)
        if not any(f["what"] == "hedge reserve" for f in forwards):
            forwards += _hedge_reserve_rows(page, number, document)
        if len(balances) < 6:
            balances += _profile_rows(page, number)
    for f in forwards:   # a currency they hold forwards in is one they deal in
        if f["ccy"] in currencies:
            currencies[f["ccy"]]["count"] += 2
    ranked = sorted(currencies.values(), key=lambda c: (-c["count"], c["code"]))
    for c in ranked:
        c.pop("strength", None)
    return {"fx_currencies": ranked[:6], "fx_forwards": forwards[:4], "fx_balances": balances[:6],
            "fx_sensitivity": sensitivity[:3], "fx_own_currency": own[:1], "fx_subsidiaries": abroad[:8],
            "fx_borrowings": loans[:2], "fx_expansion": expanding[:6]}


EMPTY = {"fx_currencies": [], "fx_forwards": [], "fx_balances": [], "fx_sensitivity": [], "fx_own_currency": [],
         "fx_subsidiaries": [], "fx_borrowings": [], "fx_expansion": []}


def merge(facts: dict, more: dict) -> dict:
    """Adds `more`'s fx_* items (pages OCR'd later) to `facts`, keeping what was already found first."""
    for key in EMPTY:
        have = facts.get(key) or []
        seen = {(i.get("code"), i.get("sentence")) for i in have}
        facts[key] = have + [i for i in more.get(key) or [] if (i.get("code"), i.get("sentence")) not in seen]
    return facts


# --- Columns ---------------------------------------------------------------------------------------------------------

COLUMNS = ["filed_fx_score", "filed_fx", "currencies_in_accounts", "currencies_in_accounts_evidence",
           "fx_forwards", "fx_forwards_evidence", "fx_balances", "fx_sensitivity", "turnover_regions",
           "fx_notes_url", "turnover_regions_url", "reporting_currency", "reporting_currency_evidence",
           "subsidiaries_abroad", "subsidiaries_abroad_evidence", "fx_borrowings", "fx_borrowings_evidence",
           "expanding_abroad", "expanding_abroad_evidence"]

# How much each fact in the company's own filings proves about its FX business (the Accounts page's "Hottest"
# order, and part of the finder's ranking). Tune against real call outcomes; every row lists what it scored.
FILED_FX_POINTS = {
    "forwards_amount": 40,    # forward contracts with a size: they buy/sell currency forward today
    "fx_provider": 30,        # an FX provider named, or holding a charge
    "hedging_policy": 20,     # how they handle FX in their own words (forwards / options / no hedging / natural hedge)
    "sensitivity": 25,        # the effect of a currency move on profit
    "fx_gain_loss_big": 25,   # FX gain/loss of £50k+ (hooks.HOOK_RULES["fx_gain_loss_min_gbp"])
    "fx_gain_loss": 10,       # a smaller FX gain/loss
    "regions": 20,            # turnover by region with a non-UK region
    "currencies": 15,         # currencies tied to the business in the accounts
    "balances": 15,           # balances held in foreign currency
    "own_currency": 35,       # accounts kept in another currency: UK costs paid in pounds from foreign income (Nov 2026)
    "subsidiaries_abroad": 20,  # subsidiaries incorporated abroad: intra-group funding and trade across currencies
    "fx_borrowings": 20,      # borrowings in another currency
}


def _where(page: int, source: str) -> str:
    return f"{source}, p{page}" if page else source


def _forward_line(f: dict) -> str:
    size = money(f["amount"], f["ccy"])
    prior = f" (prior year {money(f['prior'], f['ccy'])})" if f.get("prior") else ""
    if f["what"] == "fair value":
        return f"forward contracts valued at {size}{prior}"
    if f["what"] == "table":
        return f"forward contracts {size} in the notes' tables{prior}"
    if f["what"] == "hedge reserve":
        return f"hedging reserve {size} (the open currency hedges' value){prior}"
    verb = {"buy": "to buy ", "sell": "to sell "}.get(f.get("direction", ""), "of ")
    return f"forward contracts {verb}{size}{prior}"


def _balance_line(b: dict) -> str:
    what = f"{b['what']} " if b.get("what") and b["what"] != "currency profile" else ""
    held = f" in {b['in']}" if b.get("in") and b["in"] != b["ccy"] else ""
    return f"{what}{money(b['amount'], b['ccy'])}{held}".strip()


def _page_url(accounts_url: str, page: int, fmt: str) -> str:
    if not accounts_url:
        return ""
    return f"{accounts_url}#page={page}" if page and fmt in ("pdf", "scanned pdf") else accounts_url


def columns(facts: Optional[dict], company_name: str, accounts_url: str = "") -> dict:
    """The fx_* facts and turnover by region as row columns, each with its source (blank when the accounts are silent)."""
    f = facts or {}
    source = hooks._source_accounts(f).replace(", tagged figure", "")
    fmt = f.get("format", "")
    out = {k: "" for k in COLUMNS if k not in ("filed_fx_score", "filed_fx")}

    own = hooks._drop_own_name([{"code": c["code"], "sentence": c["sentence"]} for c in f.get("fx_currencies") or []],
                               company_name)
    kept = [c for c in f.get("fx_currencies") or [] if any(o["code"] == c["code"] for o in own)]
    if kept:
        out["currencies_in_accounts"] = ", ".join(c["code"] + (" (buys)" if c["buys"] and not c["sells"] else
                                                               " (sells)" if c["sells"] and not c["buys"] else "")
                                                  for c in kept[:4])
        best = kept[0]
        out["currencies_in_accounts_evidence"] = f"\"{best['sentence']}\" ({_where(best['page'], source)})"

    forwards = f.get("fx_forwards") or []
    if forwards:
        out["fx_forwards"] = "; ".join(dict.fromkeys(_forward_line(x) for x in forwards[:2]))
        out["fx_forwards"] = out["fx_forwards"][0].upper() + out["fx_forwards"][1:]
        out["fx_forwards_evidence"] = " | ".join(f"\"{x['sentence']}\" ({_where(x['page'], source)})" for x in forwards[:2])
    balances = f.get("fx_balances") or []
    if balances:
        out["fx_balances"] = "; ".join(dict.fromkeys(_balance_line(b) for b in balances[:4])) + \
            f" ({_where(balances[0]['page'], source)})"
    sens = (f.get("fx_sensitivity") or [None])[0]
    if sens:
        against = f" against {', '.join(sens['codes'][:2])}" if sens["codes"] else ""
        out["fx_sensitivity"] = (f"{sens['pct']:g}% move in sterling{against}: {money(sens['amount'], sens['ccy'])} "
                                 f"on profit — \"{sens['sentence']}\" ({_where(sens['page'], source)})")
    regions = [r for r in f.get("regions") or [] if r.get("value")]
    if regions:
        out["turnover_regions"] = " · ".join(f"{r['region']} {hooks.short(r['value'])}" for r in regions[:6])
        out["turnover_regions_url"] = _page_url(accounts_url, f.get("regions_page") or 0, fmt)
    own = (f.get("fx_own_currency") or [None])[0]
    code = f.get("reporting_currency") or (own or {}).get("code") or ""
    if code and code != "GBP":
        name = hooks.CURRENCY_NAMES.get(code, code)
        kind = (own or {}).get("kind", "presentation") if not f.get("reporting_currency") else "presentation"
        size = f" (turnover {money(f['turnover_foreign'], code)})" if f.get("turnover_foreign") else ""
        out["reporting_currency"] = (f"Accounts kept in {name}s{size}" if kind == "presentation"
                                     else f"Runs in {name}s (its functional currency)")
        out["reporting_currency_evidence"] = (f"\"{own['sentence']}\" ({_where(own['page'], source)})" if own
                                              else f"figures tagged in {code} ({source})")
    subs = f.get("fx_subsidiaries") or []
    if subs:
        out["subsidiaries_abroad"] = ", ".join(f"{x['country']} ({x['code']})" for x in subs[:6])
        out["subsidiaries_abroad_evidence"] = f"\"{subs[0]['sentence']}\" ({_where(subs[0]['page'], source)})"
    grow = f.get("fx_expansion") or []
    if grow:   # "Germany (EUR): new subsidiary · United States (USD): plans to set up there"
        out["expanding_abroad"] = " · ".join(f"{x['country']} ({x['code']}): {x['what']}" for x in grow[:4])
        out["expanding_abroad_evidence"] = f"\"{grow[0]['sentence']}\" ({_where(grow[0]['page'], source)})"
    loans = f.get("fx_borrowings") or []
    if loans:
        x = loans[0]
        out["fx_borrowings"] = (f"Borrowings of {money(x['amount'], x['ccy'])}" if x["amount"]
                                else f"Borrowings in {hooks.CURRENCY_NAMES.get(x['ccy'], x['ccy'])}s")
        out["fx_borrowings_evidence"] = f"\"{x['sentence']}\" ({_where(x['page'], source)})"
    first = next((x for x in forwards + balances + [sens] + [c for c in kept] if x), None)
    if first:
        out["fx_notes_url"] = _page_url(accounts_url, first.get("page") or 0, fmt)
    return out


def filed_proof(row: dict) -> tuple[int, list[str]]:
    """
    (score, what scored) from what the company's own filings say about its FX: the row's columns from
    columns() above, incumbent.columns() (fx_today) and the FX gain/loss. Customs records and niche don't count
    here: they're in fx_evidence_score.
    """
    p, lines = FILED_FX_POINTS, []

    def add(key: str, line: str) -> None:
        lines.append(f"{line} (+{p[key]})")

    fwd = row.get("fx_forwards") or ""
    today = row.get("fx_today") or ""
    if fwd:
        add("forwards_amount", fwd)
    if today.startswith("Uses an FX provider"):
        add("fx_provider", today)
    elif today and not fwd:
        add("hedging_policy", today)
    if row.get("fx_sensitivity"):
        add("sensitivity", "currency sensitivity disclosed")
    fx = row.get("fx_gain_loss_gbp") or ""
    try:
        value = float(fx) if fx != "" else None
    except ValueError:
        value = None
    if value is not None:
        big = abs(value) >= hooks.HOOK_RULES["fx_gain_loss_min_gbp"]
        add("fx_gain_loss_big" if big else "fx_gain_loss",
            f"FX {'loss' if value < 0 else 'gain'} {hooks.short(abs(value))}")
    regions = row.get("turnover_regions") or ""
    if regions and any(not hooks.is_uk(part.rsplit(" ", 1)[0]) for part in regions.split(" · ")):
        add("regions", "turnover by region")
    if row.get("currencies_in_accounts"):
        add("currencies", f"currencies in the accounts: {row['currencies_in_accounts']}")
    if row.get("fx_balances"):
        add("balances", "foreign-currency balances")
    if row.get("reporting_currency"):
        add("own_currency", row["reporting_currency"])
    if row.get("subsidiaries_abroad"):
        add("subsidiaries_abroad", f"subsidiaries abroad: {row['subsidiaries_abroad']}")
    if row.get("fx_borrowings"):
        add("fx_borrowings", row["fx_borrowings"])
    return sum(int(re.search(r"\(\+(\d+)\)$", line).group(1)) for line in lines), lines
