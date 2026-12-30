// Where a company's finance decisions are made — in the UK, or by a parent abroad (Zac, 16 Nov 2026: "come up with
// indicators that can qualify or disqualify … whether the decisions in terms of finances happen in the UK"). Rule-based,
// from the records already on the row: the owner (PSC register), the lender holding its charges, its own hedging and
// facilities, the board's residence, and the accounts' own words (sourcer/control.py's `control_clues`: group treasury,
// cash pool, parent support, group funding, amounts owed to the parent, its own revolving credit facility). Each
// indicator says which way it points and why; the verdict is a lean, never a fact — the questions are for the call.

const UK = /\b(?:united kingdom|england|scotland|wales|northern ireland|great britain|uk|jersey|guernsey|isle of man)\b/i;
// UK clearing and mid-market banks: a facility with one of these is usually arranged and run from the UK. Matches the
// finder's own bank names too (sourcer/banks.py: "Santander", "Aldermore", "Starling" … — until 29 Nov 2026 a main bank
// stored as plain "Santander" was missed).
const UK_BANKS = /\b(?:HSBC|BARCLAYS|LLOYDS|NATWEST|NATIONAL WESTMINSTER|ROYAL BANK OF SCOTLAND|BANK OF SCOTLAND|SANTANDER|INVESTEC|CLYDESDALE|VIRGIN MONEY|YORKSHIRE BANK|CLOSE BROTHERS|SHAWBROOK|ALLICA|METRO BANK|AIB GROUP \(UK\)|BANK OF IRELAND \(UK\)|ULSTER BANK|COUTTS|ARBUTHNOT|OAKNORTH|HAMPSHIRE TRUST|SECURE TRUST|UNITY TRUST|TSB|ALDERMORE|CYNERGY|STARLING|TRIODOS)\b/i;
// banks a foreign group usually brings with it: their charge suggests the group banks (and decides) abroad
const FOREIGN_BANKS = [
  [/\b(?:GOLDMAN SACHS|JP ?MORGAN|JPMORGAN|BANK OF AMERICA|CITIBANK|CITIGROUP|WELLS FARGO|MORGAN STANLEY|PNC|TRUIST|US BANK|BANK OF NEW YORK)\b/i, "US"],
  [/\b(?:DEUTSCHE BANK|COMMERZBANK|BNP PARIBAS|SOCIETE GENERALE|SOCIÉTÉ GÉNÉRALE|CREDIT AGRICOLE|CRÉDIT AGRICOLE|ING BANK|ABN AMRO|RABOBANK|NORDEA|DANSKE|SEB|SVENSKA HANDELSBANKEN|UNICREDIT|INTESA|KBC|BELFIUS|RAIFFEISEN|DZ BANK|LANDESBANK|HELABA)\b/i, "European"],
  [/\b(?:MUFG|MITSUBISHI UFJ|SUMITOMO|MIZUHO|BANK OF CHINA|ICBC|CHINA CONSTRUCTION|BANK OF INDIA|STATE BANK OF INDIA|EMIRATES NBD|QATAR NATIONAL)\b/i, "Asian / Middle Eastern"],
];

const CLUE_TEXT = {
  group_treasury: ["Treasury is run centrally by the group", -30],
  fx_by_group: ["FX is managed by the group / parent", -35],
  cash_pool: ["Part of a group cash pool", -20],
  // −20 / −10 until 12 Dec 2026: the best lead yet (a meeting, keen to proceed) is funded by its parent and says so in its
  // going-concern note, yet hedges its own currency — parent support is in nearly every subsidiary's accounts
  parent_support: ["Relies on the parent's support", -10],
  group_funding: ["Funded through the group's facilities", -20],
  owed_to_parent: ["Owes money to its parent", -5],
  own_rcf: ["Has its own revolving credit facility", 20],
  uk_treasury: ["Treasury team based in the UK", 30],
  // 29 Nov 2026, from a good lead owned abroad but run from the UK
  own_fx_policy: ["Handles its own currency risk, in its own words", 15],
  uk_bankers: ["Its own bankers in the UK", 10],
  uk_management: ["A UK management board", 5],
  // 13 Dec 2026, the parent check: its group is listed (weighed again in parentCheck)
  listed_parent: ["Its group is listed on a stock exchange — treasury is often run centrally", -5],
};

// The owner registered abroad, from the owners list ("ACME GMBH (corporate, Germany); …") or the run-from-abroad line.
export function foreignOwner(r = {}) {
  if (r.ultimate_parent && r.ultimate_parent_country && !UK.test(r.ultimate_parent_country)) return { name: r.ultimate_parent, country: r.ultimate_parent_country };
  for (const part of String(r.owners || "").split(";")) {
    const m = /^(.*?)\s*\(corporate,\s*([^)]+)\)/i.exec(part.trim());
    if (m && !UK.test(m[2])) return { name: m[1].trim(), country: m[2].trim() };
  }
  const line = /Owned from ([^(—]+?)\s*\(([^)]+)\)/.exec(r.run_from_abroad || r.owner || "");
  if (line) return { name: line[2].trim(), country: line[1].trim() };
  const by = /^Owned by (.+?) \(([^)]+)\)/.exec(r.owner || "");   // the FX filings research: "Owned by X GMBH (Germany)"
  return by && !UK.test(by[2]) && !/^\d/.test(by[2]) ? { name: by[1].trim(), country: by[2].trim() } : null;
}

// The parent check (Zac, 13 Dec 2026: "we need a parent checker developed a lot more"): not just who owns a UK arm but what
// kind of group — a family's or a person's group, or one no one controls (often widely held and listed); how big, in how
// many countries; whether the parent or the arm holds an LEI (needed to trade derivatives). From the Global LEI register
// (sourcer/gleif.py, read nightly: the arm's own record, else its owner abroad found by name) and the accounts' own words
// (a "listed_parent" clue). {kind, label, points, signs: [[text, points]]} — each sign names its source; a lean, not a fact.
let knownRegister = {};
export const setKnownParentRegister = (map) => { knownRegister = map || {}; };
export const PARENT_CHECK = { bigGroup: 200, smallGroup: 30 };
export function parentCheck(r = {}) {
  const reg = knownRegister[r.company_number] || {};
  const signs = [];
  const add = (text, points) => signs.push([text, points]);
  const size = Number(reg.group_size) || 0, countries = Number(reg.group_countries) || 0;
  const listed = /(?:^| ‖ )abroad\|listed_parent\|/.test(cluesOf(r));
  const where = (n) => `${n} compan${n === 1 ? "y" : "ies"}${countries ? ` in ${countries} countr${countries === 1 ? "y" : "ies"}` : ""}`;
  if (reg.top_owner === "individuals") add("The top of its group is owned by individuals — a family's or a person's group (LEI register)", 10);
  else if (reg.top_owner === "no controlling owner") add("No one controls the top of its group — often a widely held, listed group (LEI register)", -10);
  if (listed) add("Its accounts say the group's shares are listed on a stock exchange", -10);
  if (size >= PARENT_CHECK.bigGroup) add(`A big group: ${where(size)} (LEI register) — treasury is often central`, -10);
  else if (size && size <= PARENT_CHECK.smallGroup) add(`A small group: ${where(size)} (LEI register)`, 5);
  else if (size) add(`A group of ${where(size)} (LEI register)`, 0);
  if (/parent has no LEI/.test(reg.exception || "")) add("Its parent holds no LEI — the group trades no derivatives in the parent's name", 5);
  if (reg.lei) add("Holds its own LEI — it can trade FX forwards in its own name", 5);
  if (Number(r.group_companies_in_list) > 1) add(`${r.group_companies_in_list} of its group's UK companies are on your list — one call for the group`, 0);
  const points = signs.reduce((n, [, p]) => n + p, 0);
  const kind = reg.top_owner === "individuals" ? "family" : listed || reg.top_owner === "no controlling owner" ? "widely held"
    : size >= PARENT_CHECK.bigGroup ? "big group" : size ? "group" : "";
  const label = { family: "Family / person-owned group", "widely held": "Widely held or listed group", "big group": "Big group", group: "Group" }[kind] || "";
  return { kind, label: label && size ? `${label}, ${where(size)}` : label, points, signs };
}

// The UK-arm candidates' clues from the whole of their accounts (tools/arm_clues.py, 12 Dec 2026), on top of the finder's own
let knownArmClues = {};
export const setKnownArmClues = (map) => { knownArmClues = map || {}; };
const cluesOf = (r) => [r.control_clues, knownArmClues[r.company_number]].filter(Boolean).join(" ‖ ");
// the companies whose whole latest accounts tools/arm_clues.py has read (clues found or not): the second check below
let knownArmRead = new Set();
export const setKnownArmRead = (list) => { knownArmRead = new Set(list || []); };
const lenders = (r) => [r.incumbent_bank, r.main_bank, r.banking_relationships, r.bankers].filter(Boolean).join(" ; ");
// A UK bank it deals with in its own name — its main bank, the accounts' bankers line, or a bank holding a charge over
// it (Investec itself doesn't count: that's an existing client). "" when none is on its record.
export function ukBankOwn(r = {}) {
  const hits = [...lenders(r).matchAll(new RegExp(UK_BANKS.source, "gi"))].map((m) => m[0]).filter((b) => !/^INVESTEC$/i.test(b));
  return hits[0] || "";
}

// {verdict, lean ("uk" | "abroad" | "unclear" | "uk-owned"), score, signs: [{text, points}], questions}
export function financeSeat(r = {}) {
  const signs = [];
  const add = (text, points) => signs.push({ text, points });
  const owner = foreignOwner(r);
  if (owner) add(`Owned from ${owner.country} (${owner.name})`, -15);
  if (/\(U\.?K\.?\)|\bU\.?K\.?\s+(?:LIMITED|LTD|PLC)\b/i.test(r.company_name || "")) add("“UK” in the name — usually a foreign group's UK arm (scored in its own rule)", 0);
  const lent = lenders(r);
  const foreign = FOREIGN_BANKS.find(([rx]) => rx.test(lent));
  if (foreign) add(`Banks with ${titleCase(foreign[0].exec(lent)[0])} — a ${foreign[1]} bank, so the group likely banks abroad`, -15);
  else if (UK_BANKS.test(lent) && r.incumbent_bank) add(`Its own facility with ${titleCase(UK_BANKS.exec(lent)[0])} — a UK bank`, 20);
  if (r.fx_forwards) add("Its own forward contracts in the accounts", 25);
  else if (/^Uses/i.test(r.fx_today || "")) add(`Handles FX itself: ${r.fx_today}`, 20);
  if (r.fx_borrowings) add(`Borrows in its own name in another currency (${r.fx_borrowings})`, 10);
  // its accounts say it runs money for the group, or is a region's headquarters / hub (lead-sourcer sourcer/hub.py)
  const roles = String(r.regional_role || "").split(" | ").filter(Boolean);
  if (/treasury/.test(r.regional_role_kind || "")) add(`Runs money here: ${roles.filter((x) => /treasury|cash|intercompany/i.test(x)).join(", ") || roles[0]}`, 20);
  if (/hub/.test(r.regional_role_kind || "")) add(`A regional role in the UK: ${roles.filter((x) => !/treasury|cash|intercompany/i.test(x)).join(", ") || roles[0]}`, 10);
  const seenKinds = new Set();
  for (const clue of cluesOf(r).split(" ‖ ").filter(Boolean)) {
    const [, kind, quote] = clue.split("|");
    if (seenKinds.has(kind)) continue;   // the same kind from the finder and the full read: once
    seenKinds.add(kind);
    const [text, points] = CLUE_TEXT[kind] || [];
    if (text) add(`${text}: “${(quote || "").slice(0, 160)}”`, points);
  }
  const board = /^(\d+) of (\d+) directors/.exec(r.board_line || "");
  if (board) {
    const share = Number(board[1]) / Number(board[2]);
    if (share >= 0.5) add(`UK board: ${r.board_line}`, owner ? 15 : 5);
    else add(`Board mostly abroad: ${r.board_line}`, -15);
  }
  const score = signs.reduce((n, s) => n + s.points, 0);
  // owned abroad alone is "ask"; its own facility, hedging or UK treasury tip it to the UK, group treasury / cash pool /
  // parent support to abroad. A UK-owned company is "decided here" unless its accounts say the group runs it.
  const lean = !owner ? (score > -20 ? "uk-owned" : "abroad") : score >= 5 ? "uk" : score <= -20 ? "abroad" : "unclear";
  const verdict = { "uk-owned": "UK-owned — decided here", uk: "Owned abroad, but decides in the UK", abroad: "Likely run from abroad",
    unclear: "Unclear — ask where FX is decided" }[lean];
  const questions = lean === "uk-owned" ? [] : [
    `Is FX decided here in the UK, or by group treasury${owner ? ` in ${owner.country}` : ""}?`,
    "Do you have your own banking facilities in the UK, or does the group fund you?",
    "Who signs off a hedge — the UK finance team or the parent?",
    "Does the parent set the hedging policy, or do you?",
  ];
  return { verdict, lean, score, signs, questions, owner };
}

// This week's niche (Zac, 29 Nov 2026: "companies like [a good lead] who are owned abroad but treasury's active in the
// UK — by what bank account they use, if they use Barclays, HSBC etc., and if directors live in the UK"). Strict:
//   owned abroad   a parent registered abroad (foreignOwner)
//   UK bank        a UK bank in its own name — its main bank (the accounts' bankers line, else its newest bank charge)
//                  or the accounts naming UK bankers — and no foreign group bank holding a charge; Investec itself
//                  doesn't count (it already banks with us: a CRM check, not a new prospect)
//   UK board       half or more of its directors live in the UK (Companies House country of residence)
// and nothing in its accounts saying the group runs its treasury, FX or cash pool. `partly`: owned abroad, not run by
// the group, with one of the two (or the wider lean, financeSeat, says the UK) — the block under the strict one.
const GROUP_RUN = new Set(["group_treasury", "fx_by_group", "cash_pool"]);
const clueKinds = (r) => cluesOf(r).split(" ‖ ").filter(Boolean).map((c) => c.split("|")[1]);
// a bank's name as it writes it: "HSBC", "NatWest", "Barclays" (the register and the finder store them in capitals)
const BANK_NAMES = { HSBC: "HSBC", TSB: "TSB", NATWEST: "NatWest", OAKNORTH: "OakNorth", AIB: "AIB" };
const titleCase = (s) => s.replace(/\b\w+/g, (w) => BANK_NAMES[w.toUpperCase()] || w[0].toUpperCase() + w.slice(1).toLowerCase());
export function runFromUk(r = {}) {
  const owner = foreignOwner(r);
  const kinds = clueKinds(r);
  const groupRun = kinds.some((k) => GROUP_RUN.has(k));
  const own = [r.main_bank, r.incumbent_bank, r.bankers].filter(Boolean).join(" ; ");
  const ukBanks = [...own.matchAll(new RegExp(UK_BANKS.source, "gi"))].map((m) => m[0]).filter((b) => !/^INVESTEC$/i.test(b));
  const foreignBank = FOREIGN_BANKS.some(([rx]) => rx.test(lenders(r)));
  const bank = foreignBank || r.own_bank_client ? "" : ukBanks.length ? titleCase(ukBanks[0]) : kinds.includes("uk_bankers") ? "UK bankers named in its accounts" : "";
  const m = /^(\d+) of (\d+) directors/.exec(r.board_line || "");
  const board = m && Number(m[2]) > 0 && Number(m[1]) / Number(m[2]) >= 0.5 ? r.board_line : "";
  const strict = Boolean(owner && bank && board && !groupRun);
  const partly = Boolean(owner && !strict && !groupRun && (bank || board || financeSeat(r).lean === "uk"));
  return { owner, bank, board, groupRun, strict, partly };
}

// UK arms nobody calls (Zac, 12 Dec 2026, after a meeting with one keen to proceed: "a good amount of FX, sent off to
// their parent company, and they don't have a finance director in the UK — a finance controller — meant nobody else would
// approach this lead … they all thought the decisions would be too complicated"). A foreign trading group's UK sales arm
// that buys from its parent in the parent's currency and carries the FX in its own accounts. Points, each with its reason:
//   buys from the parent's country      customs imports from the owner's country (+25 at 20%+ of imports, else +15)
//   in the parent's currency            its main import currency is the parent's (40%+)            +15
//   sells / distributes                 a wholesale or motor-trade sector code (45 / 46)           +10
//   the FX is its own                   an FX loss in its own accounts +20, a gain/loss line +10
//   it hedges itself                    its own forwards, or its accounts saying how *the company* handles currency +5
//   desk-sized                          turnover £15m–£80m +10 (over £150m: a big group's arm, usually run by treasury — not one)
//   "UK" in its name                    the arm other banks pass by                                 +10
//   small mixed board                   a parent's director and a UK one: 3–4 directors +10, 2 +5
// Weighed on 12 Dec 2026 against his marks on the 181 companies scoring 40+ (25 good, 106 already open, 18 owned abroad):
// a "UK" name (48% of the good, 26% of the open) and an FX loss (80% v 62%) point to nobody calling; its own hedging
// (24% v 35%), a UK bank (56% v 75%) and £80m+ (8% v 19%) to a bank already there — they prove the UK decides, so they
// stay, lightly; a two-director board was on 61% of his "owned abroad" marks.
//   no finance director named           the finance controller is who to ask (others give up)      +5
//   its own UK bank                     +5
// Not one: no foreign owner, run from abroad (financeSeat), group treasury / FX by the group / a cash pool in its
// accounts, a foreign group bank holding its charges, private-equity owned, or qualified out. `fit` at UK_ARM.min+.
// Checked by hand on 12 Dec 2026 against the filed accounts of the 14 best matches: a cash pool and a giant listed parent
// were the two that misled — the cash pool is excluded when the finder has read it; a big parent shows as size.
export const UK_ARM = { min: 50, maxTurnover: 150e6 };   // 50+: 21% of those he judged were good (60+: 19%), his marks overall 11%
const PARENT_COUNTRY = [["Italy", "IT", "EUR"], ["Germany", "DE", "EUR"], ["France", "FR", "EUR"], ["Netherlands", "NL", "EUR"], ["Spain", "ES", "EUR"],
  ["Belgium", "BE", "EUR"], ["Austria", "AT", "EUR"], ["Ireland", "IE", "EUR"], ["Finland", "FI", "EUR"], ["Portugal", "PT", "EUR"], ["Luxembourg", "LU", "EUR"],
  ["Sweden", "SE", "SEK"], ["Denmark", "DK", "DKK"], ["Norway", "NO", "NOK"], ["Switzerland", "CH", "CHF"], ["Poland", "PL", "PLN"], ["Czech", "CZ", "CZK"],
  ["United States", "US", "USD"], ["USA", "US", "USD"], ["Japan", "JP", "JPY"], ["China", "CN", "CNY"], ["Canada", "CA", "CAD"], ["Korea", "KR", "KRW"],
  ["Taiwan", "TW", "TWD"], ["India", "IN", "INR"], ["Australia", "AU", "AUD"], ["Turkey", "TR", "TRY"]];
const fmtM = (n) => (n >= 1e6 ? `£${(n / 1e6).toFixed(1)}m` : `£${Math.round(n / 1e3)}k`);
export function ukArmFit(r = {}) {
  const none = { fit: false, score: 0, why: [] };
  const own = foreignOwner(r);
  if (!own || r.dropped || r.pe_backed || r.qualified === "Out") return none;
  const run = runFromUk(r);
  if (run.groupRun || FOREIGN_BANKS.some(([rx]) => rx.test(lenders(r))) || financeSeat(r).lean === "abroad") return none;
  const turnover = Number(r.turnover_gbp) || 0;
  if (turnover > UK_ARM.maxTurnover) return none;
  const [, cc, cur] = PARENT_COUNTRY.find(([name]) => String(own.country).includes(name)) || [];
  const country = String(own.country).split(/[.\n]/)[0].trim();   // the register's text can run on ("Germany.  The …")
  const why = [];
  let score = 0;
  const add = (points, text) => { score += points; why.push([text, points]); };
  const from = /from ([^;]+)/.exec(r.trade_countries || "")?.[1] || "";
  const share = cc && new RegExp(`\\b${cc} (\\d+)%`).exec(from);
  if (share) add(Number(share[1]) >= 20 ? 25 : 15, `Buys from ${country} (${share[1]}% of its imports)`);
  const ic = /^([A-Z]{3}) (\d+)%/.exec(r.import_currencies || "");
  if (cur && ic && ic[1] === cur && Number(ic[2]) >= 40) add(15, `Pays mostly in ${cur} (${ic[2]}% of imports)`);
  if (/\b4[56]\d{3}\b/.test(r.sic_codes || "")) add(10, "Sells or distributes the group's goods");
  const gl = r.fx_gain_loss_gbp === undefined || r.fx_gain_loss_gbp === "" ? null : Number(r.fx_gain_loss_gbp);
  if (gl !== null && gl < 0) add(20, `FX loss in its own accounts (${fmtM(-gl)})`);
  else if (gl !== null) add(10, "An FX line in its own accounts");
  if (r.fx_forwards || /^Uses/i.test(r.fx_today || "") || /\|own_fx_policy\|/.test(cluesOf(r))) add(5, "Hedges its own currency");
  if (turnover >= 15e6 && turnover <= 80e6) add(10, `Turnover ${fmtM(turnover)}`);
  if (/\(U\.?K\.?\)|\bU\.?K\.?\s+(?:LIMITED|LTD|PLC)\b|\((?:GB|G\.B\.|GREAT BRITAIN)\)/i.test(r.company_name || "")) add(10, "“UK” in its name — the arm other banks pass by");
  const b = /^(\d+) of (\d+)/.exec(r.board_line || "");
  if (b && Number(b[1]) >= 1 && Number(b[1]) < Number(b[2]) && Number(b[2]) <= 4) add(Number(b[2]) >= 3 ? 10 : 5, `A parent's director and a UK one (${r.board_line})`);
  if (!/financ|cfo/i.test(r.finance_contact_role || "")) add(5, "No finance director named — ask for the finance controller");
  if (run.bank) add(5, `Its own UK bank: ${run.bank}`);
  // what kind of group owns it (parentCheck, 13 Dec 2026): a family's group lets its UK arm run its money more often than a
  // widely held, listed or very big one
  for (const [text, points] of parentCheck(r).signs) if (points) add(points, text);
  return { fit: score >= UK_ARM.min, score, why, owner: { ...own, country }, parent: parentCheck(r) };
}

// Run from the UK? A score for every company on New FD & PE (Zac, 29 Dec 2026: "cross checked the same way that we do for
// the other companies — if it banks with Barclays or a UK bank, and if it has a financial controller or director named in
// the UK … give me a score that predicts if it's run from the UK"). 0–100 from 50, each point with its reason: who owns it,
// the bank in its own name (from its accounts and charges), its own hedging, what its accounts say about group treasury,
// the board's residence, and where the new finance director lives (the register) or a finance person named on its own
// records. An estimate from public records, not a fact: the call confirms it. Weights set by hand on 29 Dec 2026, to be
// recalibrated from his marks on this tab.
export const UK_RUN = { start: 50, likely: 70, unlikely: 40 };
const UK_PLACE = /\b(?:united kingdom|england|scotland|wales|northern ireland|great britain|uk|britain)\b/i;
export function ukRunScore(r = {}, { based = "", basedFrom = "on the register", finance = null } = {}) {
  const why = [];
  let score = UK_RUN.start;
  const add = (points, text) => { if (points) { score += points; why.push([text, points]); } };
  const owner = foreignOwner(r);
  add(owner ? -15 : 20, owner ? `Owned from ${owner.country} (${owner.name})` : "UK-owned: no parent abroad on the register");
  const kinds = clueKinds(r);
  if (kinds.some((k) => GROUP_RUN.has(k))) add(-25, "Its accounts say the group runs its treasury, FX or cash pool");
  const lent = lenders(r);
  const foreign = FOREIGN_BANKS.find(([rx]) => rx.test(lent));
  const bank = ukBankOwn(r);
  if (foreign) add(-15, `Banks with ${titleCase(foreign[0].exec(lent)[0])}, a ${foreign[1]} bank: the group likely banks abroad`);
  else if (bank) add(15, `Banks with ${titleCase(bank)}, a UK bank, in its own name`);
  else if (kinds.includes("uk_bankers")) add(10, "UK bankers named in its accounts");
  if (r.fx_forwards || /^Uses/i.test(r.fx_today || "") || kinds.includes("own_fx_policy")) add(10, "Handles its own currency risk");
  if (kinds.includes("uk_treasury") || /treasury/.test(r.regional_role_kind || "")) add(10, "Treasury run in the UK");
  if (kinds.includes("own_rcf")) add(5, "Its own revolving credit facility");
  const board = /^(\d+) of (\d+) directors/.exec(r.board_line || "");
  if (board && Number(board[2]) > 0) add(Number(board[1]) / Number(board[2]) >= 0.5 ? 10 : -10, Number(board[1]) / Number(board[2]) >= 0.5 ? `UK board: ${r.board_line}` : `Board mostly abroad: ${r.board_line}`);
  if (based) add(UK_PLACE.test(based) ? 15 : -15, UK_PLACE.test(based) ? `The new finance director is based in the UK (${based}, ${basedFrom})` : `The new finance director is based abroad (${based}, ${basedFrom})`);
  else if (finance?.name) add(10, `A finance person named here: ${finance.name} (${finance.role}${finance.source ? `, ${finance.source}` : ""})`);
  else if (/financ|cfo|controller/i.test(r.finance_contact_role || "")) add(5, `A finance contact on its record: ${r.finance_contact_role}`);
  score = Math.max(5, Math.min(95, score));
  const band = score >= UK_RUN.likely ? "Likely run from the UK" : score <= UK_RUN.unlikely ? "Likely run from abroad" : "Unclear: ask where FX is decided";
  return { score, band, why };
}

export const SEAT_LABEL = { "uk-owned": "UK-owned", uk: "Decides in UK", abroad: "Run from abroad", unclear: "Ask where decided" };

// Who owns it, all the way up, and is that in the UK (Zac, 16 Nov 2026: "figure out if they're based in the UK —
// that's our primary targets"). From, best first: the accounts' own "ultimate parent … incorporated in X" sentence; the
// daily ownership pass's walk up the register (`group`: {top, top_name, hops, abroad} — the top UK parent and any owner
// registered abroad above it); the company's own owners list. {status: "uk" | "foreign" | "unknown", owner, country,
// chain, source, searches: [[label, url]]} — the searches are Google links to check it by hand, never fetched.
const google = (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;
// `search`: the web search's answer (lead-sourcer/sourcer/owner_search.py — {owner, kind, country, quote, url}): the owner a
// person would name (TowerBrook, Investindustrial, a founder) where the registers stop at a holding company.
export function ownershipOf(r = {}, group = null, lei = null, search = null) {
  const name = r.company_name || "";
  // what each source says: {from, status, owner, country}
  const says = [];
  if (r.ultimate_parent && r.ultimate_parent_country) {
    says.push({ from: "accounts", status: UK.test(r.ultimate_parent_country) ? "uk" : "foreign", owner: r.ultimate_parent, country: r.ultimate_parent_country });
  } else if (r.ultimate_parent) {
    // named in the accounts without where it's incorporated ("The ultimate parent undertaking is Acme Holdings Limited.")
    says.push({ from: "accounts", status: "unknown", owner: r.ultimate_parent, country: "", note: "named in its accounts, country not stated" });
  }
  if (lei) {
    const top = lei.ultimate || lei.direct;
    const country = lei.ultimate ? lei.ultimate_country : lei.direct_country;
    if (top) says.push({ from: "LEI register", status: UK.test(country) ? "uk" : "foreign", owner: top, country });
    else if (/individuals/.test(lei.exception || "")) says.push({ from: "LEI register", status: "uk", owner: "", country: "UK", note: lei.exception });
  }
  // Companies House: an owner registered abroad above the top UK parent; else a foreign corporate owner; else people as
  // owners and where they live; a UK parent alone is only "UK" when something says who owns that parent (16 Nov 2026
  // sample: a company with no owner on the register was read as UK-owned — Mango, BoomBit — so that's "not known" now)
  const people = [...String(r.owners || "").matchAll(/\(individual,\s*([^)]+)\)/gi)].map((m) => m[1].trim());
  if (group?.abroad) {
    const m = /^(.*?)(?:\s*\(([^)]+)\))?$/.exec(group.abroad);
    if (!m[2]) says.push({ from: "Companies House", status: "unknown", owner: m[1], country: "", note: "registered outside the UK register, country not given" });
    else says.push({ from: "Companies House", status: UK.test(m[2]) ? "uk" : "foreign", owner: m[1], country: m[2] });
  } else {
    const f = foreignOwner({ ...r, ultimate_parent: "" });
    if (f) says.push({ from: "Companies House", status: "foreign", owner: f.name, country: f.country });
    else if (people.length && people.every((c) => !UK.test(c))) says.push({ from: "Companies House", status: "foreign", owner: "", country: people[0], note: "owned by individuals living abroad" });
    else if (people.length) says.push({ from: "Companies House", status: "uk", owner: group?.hops ? group.top_name : "", country: "UK", note: "owned by individuals in the UK" });
    else if (/^Owned by \d+ individual/.test(r.owner || "")) says.push({ from: "Companies House", status: "unknown", owner: "", country: "", note: "owned by individuals, where they live not read yet" });
    else if (group?.hops) says.push({ from: "Companies House", status: "unknown", owner: group.top_name, country: "", note: "top UK parent; who owns it isn't on the register" });
  }
  if (search?.owner) {
    const c = search.country || "";
    says.push({ from: "web search", status: c ? (UK.test(c) ? "uk" : "foreign") : "unknown", owner: search.owner, country: c,
      kind: search.kind, quote: search.quote, url: search.url,
      note: `${search.kind === "pe" ? "private equity" : search.kind === "person" ? "a person" : "a company"}${c ? "" : ", country not stated"}` });
  }
  // the owner shown: the search's (the name a person would give) when it found one, else the best source's
  let found = says.find((x) => x.from === "web search");
  // a register (accounts, LEI, Companies House) naming a foreign parent outranks a search that names another country
  // (16 Nov 2026: the search gave Motorola UK an Israeli sister company; the register says Motorola Solutions Inc, US)
  const registered = says.find((x) => x.from !== "web search" && x.status === "foreign" && x.owner);
  if (found && registered && found.country && registered.country && found.country !== registered.country
      && !UK.test(found.country)) found = null;
  // a foreign owner named anywhere wins (the register can stop at a UK holding company the accounts or LEI see past);
  // then any definite answer; "not known" only when nothing is definite
  const known = says.filter((x) => x.status !== "unknown" && (found || x.from !== "web search"));
  const best = (registered && !found ? registered : null) || known.find((x) => x.status === "foreign") || known.find((x) => x.owner) || known[0] || says[0];
  const status = best ? best.status : "unknown";
  const owner = found?.owner || best?.owner || (group?.hops ? group.top_name : "");
  const country = best?.country || "";
  const agree = known.length > 1 && known.every((x) => x.status === status);
  const chain = [name];
  if (group?.hops && group.top_name) chain.push(`${group.top_name} (UK)`);
  if (best?.owner && best.owner !== chain[chain.length - 1] && best.owner !== name && best.owner !== owner) chain.push(best.status === "foreign" ? `${best.owner} (${best.country})` : best.owner);
  // the search's own steps up the chain ("who owns X?" → a company → "who owns that?")
  for (const step of (found ? (search?.chain || []).map((c) => (typeof c === "string" ? c : c?.owner || "")).slice(0, -1) : [])) if (step && !chain.some((c) => c.startsWith(step))) chain.push(step);
  if (owner && owner !== chain[chain.length - 1] && owner !== name) chain.push(found?.country || (status === "foreign" && !found) ? `${owner} (${found?.country || country})` : owner);
  const searches = [[`Who owns ${name}?`, google(`who owns ${name}`)]];
  const top = owner && owner !== name ? owner : group?.top_name;
  if (top && top !== name) searches.push([`Where is ${top} based?`, google(`${top} headquarters`)]);
  searches.push([`${name} parent company`, google(`"${name}" parent company`)]);
  const source = best ? `${best.from}${known.length > 1 ? (agree ? ` (${known.length} sources agree)` : " (sources differ — check)") : ""}` : "";
  return { status, owner, country, chain, source, says, agree, searches, kind: found?.kind || "", evidence: found ? { quote: found.quote, url: found.url } : null };
}
export const OWNERSHIP_LABEL = { uk: "UK-owned", foreign: "Foreign-owned", unknown: "Owner not known" };

// The second check on a company owned abroad (30 Dec 2026, Zac: "for the companies which are owned abroad … if we do a
// second check into the accounts and if they don't have a director in the UK or decision-maker finance in the UK or UK
// bank we can just mark it down instead of me manually doing it"). His three checks, in his words:
//   a director in the UK            any current director whose country of residence is the UK (the register)
//   finance decided in the UK       its records lean UK (financeSeat "uk"), or any one sign of it: its own facility, its
//                                   own hedging, UK treasury or management, a regional role
//   a UK bank                       a UK bank in its own name, or UK bankers named in its accounts (runFromUk)
// "abroad" — marked down: none of the three, once each has been read: the directors' residence on the register and the
// whole of its latest accounts (tools/arm_clues.py — the nightly finder reads only some pages, so a bankers line it missed
// would mark down a UK-run company); or its accounts say the group runs its treasury, FX or a cash pool. "uk": one of the
// three. "unknown": not read enough yet (`missing` says what) — the nightly ranking queues the accounts read. Not owned
// abroad: "" (nothing to check).
// Sharpened the same day (Zac: "if they have barely any people working in the UK, no UK bank and no obvious FD that lives
// in the UK"): with its staff known (the accounts' average employees, `employees`), more than STAFF_FEW is a UK operation
// and a UK sign, STAFF_FEW or fewer is "barely any people" and the directors no longer count (one UK director on a
// foreign arm is common and said nothing on his marks: 87% of his "Owned abroad" marks had one); a finance person on the
// register living in the UK (finance_contact_based) is a UK sign. Staff unknown: a UK director still keeps it.
export const STAFF_FEW = 10;
const FINANCE_TITLE = /\b(?:financ\w*|CFO|FD|controller|treasur\w*|accountant)\b/i;
export function abroadCheck(r = {}) {
  const owner = foreignOwner(r);
  if (!owner) return { state: "", why: [], missing: [] };
  const u = runFromUk(r);
  const seat = financeSeat(r);
  const board = /^(\d+) of (\d+) directors/.exec(r.board_line || "");
  const ukDirectors = board ? Number(board[1]) : null;
  const read = knownArmRead.has(r.company_number);
  // finance decided here: the lean says so, or any one of its signs for the UK besides the board (its own hedging, its own
  // facility, money run here, UK management in its accounts) — the doubt goes to keeping it
  const ukFinance = seat.lean === "uk" ? "its records say finance is decided here"
    : seat.signs.find((x) => x.points > 0 && !/^UK board/.test(x.text))?.text || "";
  const staff = Number(r.employees) || 0;
  const fdUk = FINANCE_TITLE.test(r.finance_contact_role || "") && UK_PLACE.test(r.finance_contact_based || "")
    ? `a finance person living in the UK: ${r.finance_contact_role} (${r.finance_contact_based})` : "";
  const uk = [staff ? staff > STAFF_FEW && `${staff.toLocaleString("en-GB")} staff in its accounts` : ukDirectors > 0 && `${r.board_line}`,
    ukFinance, fdUk, u.bank && `a UK bank: ${u.bank}`].filter(Boolean);
  if (uk.length && !u.groupRun) return { state: "uk", why: uk, missing: [] };
  const owned = `Owned from ${owner.country}`;
  if (u.groupRun) {
    const clue = cluesOf(r).split(" ‖ ").map((c) => c.split("|")).find(([, k]) => GROUP_RUN.has(k));
    return { state: "abroad", why: [owned, `its accounts say the group runs its money${clue?.[2] ? `: “${clue[2].slice(0, 140)}”` : ""}`], missing: [] };
  }
  const missing = [!board && "where its directors live", !read && "the whole of its latest accounts (bank, who decides finance)"].filter(Boolean);
  if (missing.length) return { state: "unknown", why: [], missing };
  return { state: "abroad", why: [owned, staff ? `barely any people in the UK (${staff} staff in its accounts)` : `no director lives in the UK (${r.board_line})`,
    "no finance person on the register living in the UK, and nothing in its records says finance is decided here",
    "no UK bank in its own name or its accounts"], missing: [] };
}

