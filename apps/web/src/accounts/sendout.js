// The weekly gift send-out (Zac, 27 Nov 2026: "pick on Wednesday evening 15 of my good leads and get their registered
// address; once I enrich, add the contact name"). From Wednesday 18:00 UK time the Send-out tab freezes a batch of 30 (15 until 2 Dec 2026)
// of his good leads (the Top 20
// order, `topGoodLeads`), skipping any company already in a batch, contacted, out, or a second company of a group
// already in the batch. Each row carries its registered office split into the Cedar sheet's columns, with a flag when
// the address is probably not where the team works (care of someone, a PO box, or a postcode shared by many companies —
// an accountant's or a registered-office service; 26 Nov 2026: two of fifteen hand-picked addresses were wrong). The
// contact names come from Cognism, so they're typed on the page and kept only in that browser tab (never saved: what
// Cognism returns stays there). Rule-based, no AI.
import { financeSeat, foreignOwner, runFromUk, ukBankOwn } from "./control.js";
import { naturalCompany } from "./email.js";
import { goodLeadsList, groupKey, isOut, matchCompanies, presentedContact, splitName, topGoodLeads, TOP_GOOD } from "./format.js";

export const SENDOUT = {
  n: 30,             // companies a week (15 until 2 Dec 2026 — Zac: "pick our best 30 leads")
  day: 3, hour: 18,  // Wednesday, 18:00 UK time
  sharedMin: 40,     // companies registered at one postcode before it's flagged as a probable accountant's / service address
  staleDays: 730,    // no accounts filed for two years: skipped (2 Dec 2026: two of the 30 had nothing newer than 2021 online)
  firstWeek: "2026-12-02",   // the first batch picked (the tab went live after the week of 25 Nov's gifts had gone out)
};
// Batches are picked from the first week on; before it the tab shows what it would pick and saves nothing, so no good
// lead is used up on a week that was sent by hand.
export const sendoutLive = (week, rules = SENDOUT) => String(week || "") >= rules.firstWeek;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// The batch's week: the UK date of the latest Wednesday whose 18:00 has passed ("2026-11-25" all through to the next
// Wednesday 18:00). UK time whatever the browser's zone, summer time included.
export function sendoutWeek(now = new Date(), { day = SENDOUT.day, hour = SENDOUT.hour } = {}) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short",
  }).formatToParts(now).map((x) => [x.type, x.value]));
  let back = (WEEKDAYS.indexOf(p.weekday) - day + 7) % 7;
  if (back === 0 && Number(p.hour) < hour) back = 7;
  return new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) - back)).toISOString().slice(0, 10);
}

// The week a send-out done by hand most likely belongs to: this week's, until its batch is picked (before the first
// live week, or before Wednesday 6pm), else the week before.
export const addWeeks = (week, n) => new Date(Date.parse(`${week}T12:00:00Z`) + n * 7 * 864e5).toISOString().slice(0, 10);
export function handWeek(batches = [], week = sendoutWeek(), rules = SENDOUT) {
  return !sendoutLive(week, rules) && !batches.some((b) => b.week === week && b.companies?.length) ? week : addWeeks(week, -1);
}

// The companies in a pasted send-out — names or numbers a line, cells from the Cedar sheet, or the sheet copied as
// one run of text with nothing between the cells ("…0118 000 0000SamWhitfieldACME TRADING LIMITED4 Mill Lane…"):
// what the usual matcher misses is searched for every listed company's full name (two words or more, the longest
// first, so "ACME TRADING LTD" isn't read as "TRADING LTD").
const fullName = (s) => String(s || "").toUpperCase().replace(/&/g, " AND ").replace(/PUBLIC LIMITED COMPANY/g, "PLC").replace(/LIMITED/g, "LTD")
  .replace(/[^A-Z0-9&]+/g, " ").trim();
export function matchSent(text = "", rows = []) {
  const { matched, unmatched } = matchCompanies(text, rows);
  const found = new Map(matched.map((m) => [m.row.company_number, m.row]));
  const left = [];
  if (unmatched.length) {
    const names = rows.map((r) => [fullName(r.company_name), r]).filter(([k]) => k.length >= 12 && k.includes(" "))
      .sort((a, b) => b[0].length - a[0].length);
    for (const item of unmatched) {
      let t = fullName(item), hit = false;
      for (const [k, r] of names) {
        const i = t.indexOf(k);
        if (i < 0) continue;
        hit = true;
        if (!found.has(r.company_number)) found.set(r.company_number, r);
        t = t.slice(0, i) + " ".repeat(k.length) + t.slice(i + k.length);
      }
      if (!hit) left.push(item);
    }
  }
  return { rows: [...found.values()], unmatched: left };
}

// A stored batch in today's shape: gifts sent by hand in `hand`, apart from the picked `companies` (one saved by hand
// before that — {by_hand: true, companies} — reads as all hand-sent). Same as api/accounts.mjs's sendoutBatch.
export const sendoutBatch = (b = {}) => (b.by_hand
  ? (({ by_hand, sent_at, companies, ...rest }) => ({ ...rest, companies: [], hand: [...new Set([...(rest.hand || []), ...(companies || [])])] }))(b)
  : { ...b, companies: b.companies || [] });

// Why a good lead can't go in the send-out (Zac, 2 Dec 2026: "build a system that can pick 30 of them, confirm they've got
// the right addresses; if they haven't, it will get new ones"): an address that's probably not where the team works
// (care of, a PO box, none, or a postcode shared by `sharedMin`+ companies — that week 6 of 30 sat at postcodes shared by
// 120 to 74,000), no accounts filed for two years, or FX decided abroad (below). Empty when it can go.
export function sendoutCheck(r = {}, { shared = 0, today = Date.now(), rules = SENDOUT, to = null } = {}) {
  // a send-to address he saved (checked against the company's own site) replaces the registered office's check
  const why = to ? [] : addressFlags(r, { shared, rules }).map((f) => ({ kind: "address", text: f.text }));
  const filed = Date.parse(r.accounts_filed_on || "");
  if (Number.isFinite(filed) && today - filed > rules.staleDays * 864e5) {
    why.push({ kind: "stale", text: `Last accounts filed ${String(r.accounts_filed_on).slice(0, 10)} — over two years ago` });
  }
  // FX decided abroad: the records lean that way, or it's owned abroad with nothing showing the UK runs its money — no UK
  // bank in its own name (nor a lean to the UK), or its accounts say the group runs its treasury, FX or cash pool.
  // (2 Dec 2026: a US-listed group's UK arm, no bank of its own on record, got through the lean alone.)
  const owner = foreignOwner(r);
  const lean = financeSeat(r).lean;
  if (lean === "abroad") why.push({ kind: "abroad", text: "Its FX looks run from abroad (group treasury)" });
  else if (owner && runFromUk(r).groupRun) why.push({ kind: "abroad", text: `Owned from ${owner.country}; its accounts say the group runs its money` });
  else if (owner && lean !== "uk" && !ukBankOwn(r)) {
    why.push({ kind: "abroad", text: `Owned from ${owner.country} with no UK bank in its own name — FX likely decided by the group` });
  }
  return why;
}

// Every company already sent a gift (Zac, 2 Dec 2026: "I don't want any of the leads I have already sent out to on this
// new list … remove them off good leads, give them their own page"): sent by hand (a week's `hand` list) or in a week
// marked sent. {number: {week, how: "hand" | "batch"}}, the earliest week first.
export function sentOut(batches = []) {
  const sent = new Map();
  const weeks = batches.map(sendoutBatch).sort((a, b) => a.week.localeCompare(b.week));
  for (const b of weeks) {
    for (const n of b.hand || []) if (!sent.has(n)) sent.set(n, { week: b.week, how: "hand" });
    if (b.sent_at) for (const n of b.companies) if (!sent.has(n)) sent.set(n, { week: b.week, how: "batch" });
  }
  return sent;
}

// The contact's name for the gift (Zac, 2 Dec 2026: "why hasn't it got names — all my good leads in the notes have
// names"): from his own note on the company, a name next to a role ("Sam Whitfield FD", "head of finance Jo Bloggs"),
// else the finance contact on the public record. A suggestion in the boxes, which he can change; nothing is saved.
const ROLE = "finance director|financial director|group fd|fd|cfo|chief financial officer|head of finance|finance manager|"
  + "financial controller|fc|managing director|md|ceo|chief executive|owner|co-founder|founder|director|vice president|vp|chairman|treasurer|controller";
const NAME_WORD = "[A-Za-z][A-Za-z'’-]+";
const BEFORE_ROLE = new RegExp(`(?:^|[^A-Za-z'’-])(${NAME_WORD})\\s+(${NAME_WORD})\\s*[,(:–-]?\\s*(?:(?:is|the|our|their|as|a)\\s+)*(?:${ROLE})\\b`, "gi");
// the role in any case, the name after it capitalised (a role first, then "Alex Rivers", not "keen to")
const anyCase = (p) => p.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`);
const AFTER_ROLE = new RegExp(`\\b(?:${anyCase(ROLE)})\\b\\s*[,:–-]?\\s*(?:(?:is|was)\\s+)?([A-Z][A-Za-z'’-]+)\\s+([A-Za-z][A-Za-z'’-]+)`, "g");
const NOT_NAMES = new Set(("a an the and or but to of in on at for with from by as is was are be been it its it's this that these those "
  + "call called calling ring rang email emailed spoke speak speaking ask asked send sent give gave get got go going went meet meeting met "
  + "good great best lead leads note notes defo worth today tomorrow yesterday week weeks month new old next last first second third "
  + "could would should will can may might must need needs want wants said says told tell think thinks maybe probably likely "
  + "in-charge charge finances finance financial company group limited ltd plc holdings uk us fx bank banks investec crm zint cognism "
  + "director directors owner owners founder ceo cfo fd md vp head manager controller chairman treasurer team their his her our my "
  + "who whom which what where when why how not no yes also just only still now then here there back again check checked "
  + "owned run runs based abroad parent new-fd current former ex interim acting deputy assistant senior junior chief vice president "
  + "monday tuesday wednesday thursday friday morning afternoon evening mr mrs ms dr "
  + "before after contacted contact keen spoke emailed rang replied reply follow followed up chase chased lost won "
  // firms a note names that aren't the contact (auditors, banks)
  + "thornton deloitte kpmg pwc bdo rsm mazars forvis barclays hsbc natwest lloyds santander").split(/\s+/));
// words that are also surnames count as names when written with a capital ("Sam Banks md", not "banks with HSBC")
const SURNAMES_TOO = new Set(["bank", "banks", "chase", "lord", "young", "king", "long"]);
const nameOk = (w) => w.length >= 2 && !/\d/.test(w)
  && (!NOT_NAMES.has(w.toLowerCase()) || (SURNAMES_TOO.has(w.toLowerCase()) && /^[A-Z]/.test(w)));
// A first name read from his own note has to be a known first name (3 Dec 2026: a note's "Barclay if …" and "contacted
// before …" came out as names): blank beats a wrong name on a gift. Names on the record (the register, the accounts)
// are read without it.
const FIRST_NAMES = new Set(("aaron abby abdul abigail adam adrian aidan aiden alan alastair albert alec alex alexa alexander alexandra alexis alfie ali alice alicia alison alistair allan amanda amber amelia amir amit amy ana andre andrea andreas andrew andy angela angus anil anita ann anna anne annette anthony antonio april archie arjun arthur ash ashley ashok aisha barbara barry beatrice becky ben benjamin bernard beth bethany bill billy blake bob bradley brandon brendan brian bridget bruce bryan caitlin callum calum cameron carl carla carlos carmen carol caroline carolyn carrie catherine cathy charles charlie charlotte chloe chris christian christina christine christopher claire clare clive colin connor conor craig dale damian damien dan dana daniel danielle danny darren dave david dawn dean debbie deborah declan denise dennis derek diana diane dominic don donna doug douglas duncan dylan ed eddie edward eileen elaine eleanor elena eliza elizabeth ella ellie emily emma eric erin ethan eva eve evelyn faisal fatima felix fiona frances francesca francis frank fraser freddie frederick gail gareth garry gary gavin gemma geoff geoffrey george georgia georgina gerald gerard gill gillian giles glen glenn gordon graeme graham grant greg gregory hamish hannah harriet harrison harry hassan hayley heather helen henry holly howard hugh hugo iain ian imogen imran isaac isabel isabella isabelle jack jackie jacob jade jake james jamie jan jane janet janice jasmine jason jay jayne jean jeff jeffrey jemma jenna jennifer jenny jeremy jess jessica jill jim jimmy jo joan joanna joanne jodie joe joel john johnny jon jonathan jordan jose joseph josh joshua joy joyce judith judy jules julia julian julie justin karen karl kate katherine kathleen kathryn kathy katie katy kay keith kelly ken kenneth kenny kerry kevin kieran kim kirsty kristian kyle lars laura lauren lawrence leah lee leigh leo leon lesley leslie lewis liam lily linda lindsay lisa liz lloyd logan lorna lorraine louis louisa louise lucas lucy luke lynn lynne maddie madeleine maggie malcolm mandy manoj marc marcus margaret maria marian marie mark martin martyn mary matt matthew maureen max megan melanie melissa mia michael michaela michelle mick mike miles millie mohamed mohammed molly monica morgan muhammad nadia naomi natalie natasha nathan neil nicholas nick nicky nicola nicole nigel niall nina noah noel norman oliver olivia omar oscar owen paddy pamela patricia patrick paul paula pauline penny pete peter phil philip phillip phoebe pippa polly priya rachael rachel rahul raj rajesh ralph ray raymond rebecca reece rhys richard rick rob robbie robert robin rod roger rohan ron ronan ronald rory rosa rose rosie ross roy ruby rupert russell ruth ryan annelie anneliese daria hakan johan pieter hendrik hans jurgen stefan marco luca giulia sofia ingrid astrid erik sven kenji hiroshi takeshi yuki sadie sally sam samantha samuel sandra sanjay sara sarah scott sean sebastian seb shane sharon shaun sheila shirley simon sion sonia sophia sophie stacey stanley steph stephanie stephen steve steven stewart stuart sue susan suzanne sylvia tara ted terence teresa terry thomas tim timothy toby tom tommy tony tracey tracy trevor tristan tyler valerie vanessa vicky victor victoria vikram vince vincent vivien warren wayne wendy will william yasmin yvonne zac zach zachary zoe").split(" "));
const firstOk = (w) => FIRST_NAMES.has(String(w).toLowerCase()) && nameOk(w);
const cap = (w) => w.split(/([-'’])/).map((p) => (/^[a-z]/i.test(p) ? p[0].toUpperCase() + p.slice(1).toLowerCase() : p)).join("");
// How he writes them (3 Dec 2026): the name first ("Sam Whitfield great lead, is fd"), next to the role ("Jo Bloggs md",
// "fd is Alex rivers"), or as an email name ("fc is sam.whitfield"). Made-up names here: the repo is public.
const capd = (w) => /^[A-Z]/.test(w);
const START_NAME = /^\s*([A-Za-z][A-Za-z'’-]+)\s+([A-Za-z][A-Za-z'’-]+)\b/;
const EMAIL_NAME = new RegExp(`\\b(?:${anyCase(ROLE)})\\b\\s*(?:is\\s+|:\\s*|-\\s*)?([a-z]{2,})[._]([a-z]{2,})\\b`, "i");
const MID_NAME = /\b([A-Z][a-z'’-]+)\s+((?:(?:Du|De|Da|Di|Van|Von|Le|La|Mac|Mc|O')\s+)?[A-Z][a-z'’-]+)\b(\s+(?:Limited|Ltd|Group|Holdings|Plc|LLP|&))?/g;
export function contactFromNote(text = "", { known = true } = {}) {
  const t = String(text || "").replace(/\s+/g, " ");
  // a name is trusted when both words are written with capitals, or the first is a known first name
  // (an "-ed"/"-ing" word isn't a first name unless it's a known one: "Contacted Before")
  const ok = (a, b) => nameOk(a) && nameOk(b) && (!known || firstOk(a) || (capd(a) && capd(b) && !/(?:ed|ing)$/i.test(a)));
  const start = START_NAME.exec(t);
  if (known && start && capd(start[1]) && capd(start[2]) && ok(start[1], start[2])) return { first: cap(start[1]), last: cap(start[2]) };
  for (const rx of [BEFORE_ROLE, AFTER_ROLE]) {
    rx.lastIndex = 0;
    for (let m = rx.exec(t); m; m = rx.exec(t)) {
      if (ok(m[1], m[2])) return { first: cap(m[1]), last: cap(m[2]) };
      rx.lastIndex = m.index + 1;
    }
  }
  const mail = EMAIL_NAME.exec(t);
  if (mail && ok(mail[1], mail[2]) && firstOk(mail[1])) return { first: cap(mail[1]), last: cap(mail[2]) };
  // a name in the middle with no role ("worth a touch Sam Du Whitfield"): a known first name, a capitalised surname
  // (with its "Du", "Van" …), and not the start of a company's name
  if (known) {
    MID_NAME.lastIndex = 0;
    for (let m = MID_NAME.exec(t); m; m = MID_NAME.exec(t)) {
      const last = m[2].split(" ").pop();
      if (firstOk(m[1]) && nameOk(last) && !m[3]) return { first: cap(m[1]), last: m[2] };
    }
  }
  return { first: "", last: "" };
}
// "Sam Whitfield was appointed …", "Jo Bloggs (appointed 1 March 2026)": a full first name, not an initial
const APPOINTED = /\b([A-Z][a-z'’-]+)\s+(?:[A-Z]\.?\s+)?([A-Z][a-z'’-]+)\s*(?:,\s*|\(\s*)?(?:was\s+|has\s+been\s+|who\s+was\s+)?appointed\b/;
// A person's name at the start of a record's text: "Sam Whitfield (2026-10)", "Jane Smith appointed 3 Nov 2026".
const NAME_AT_START = /^(?:Mr|Mrs|Ms|Miss|Dr)?\.?\s*([A-Z][A-Za-z'’-]+)\s+(?:[A-Z][A-Za-z'’-]+\s+)?([A-Z][A-Za-z'’-]+)\b/;
function nameAtStart(text = "") {
  const m = NAME_AT_START.exec(String(text || "").trim());
  return m && nameOk(m[1]) && nameOk(m[2]) ? { first: cap(m[1]), last: cap(m[2]) } : null;
}
// The FD named on a good lead's record (Zac, 3 Dec 2026: "all of my good leads have FDs named — why have leads on
// send-out not got names?"): the finance contact, else a new FD from the register or the accounts.
function fdOnRecord(r = {}) {
  if (presentedContact(r)) { const { first, last } = splitName(r.finance_contact); if (first && last) return { first, last }; }
  const fd = String(r.lead_flags?.newFd ? r.lead_flags.fdWhy || "" : "");
  if (fd && !/^Hiring/i.test(fd)) {
    const found = nameAtStart(fd.replace(/^New finance director:?\s*/i, "").replace(/^\((.*)\)$/, "$1"));
    if (found) return found;
  }
  // the accounts: "Finance director appointed <when>", the name in the sentence it was read from
  if (r.new_fd_in_accounts && r.new_fd_in_accounts_evidence) {
    const t = String(r.new_fd_in_accounts_evidence);
    const byRole = contactFromNote(t, { known: false });
    if (byRole.first) return byRole;
    const m = APPOINTED.exec(t);
    if (m && nameOk(m[1]) && nameOk(m[2])) return { first: cap(m[1]), last: cap(m[2]) };
  }
  return null;
}
export function contactFor(r = {}, note = "") {
  const fromNote = contactFromNote(note);
  if (fromNote.first) return { ...fromNote, source: "your notes" };
  const fd = fdOnRecord(r);
  if (fd) return { ...fd, source: "the FD on its record" };
  const reg = officerOnRecord(r);
  if (reg) return reg;
  return { first: "", last: "", source: "" };
}

// No FD anywhere (3 Dec 2026, Zac: "names on everything"): the register's people, the finance-shaped one first — the
// company secretary who's also a director (most often the finance lead), the secretary, the director who signed the
// accounts, then the lead director. Each says which it is, so he knows it's the register's best guess, not an FD.
const OFFICER_ORDER = [
  [/company secretary and director/i, "the register: company secretary and director"],
  [/company secretary/i, "the register: company secretary"],
  [/signed the accounts/i, "the register: signed the accounts"],
];
export function officerOnRecord(r = {}) {
  const clues = String(r.finance_contact_clues || "").split(" | ").map((c) => c.split(" — ")).filter((c) => c[0] && c[1]);
  for (const [rx, source] of OFFICER_ORDER) {
    const hit = clues.find((c) => rx.test(c[1]));
    if (hit) { const { first, last } = splitName(hit[0]); if (first && last) return { first, last, source }; }
  }
  if (r.lead_director) { const { first, last } = splitName(r.lead_director); if (first && last) return { first, last, source: "the register: lead director" }; }
  return null;
}

// Every company that's been in a batch (picked, or swapped out by Zac): never picked again.
// The companies on the send-out and not yet marked sent: this week's batch and any earlier one still waiting (14 Dec
// 2026: the 2 Dec batch wasn't marked sent before Wednesday's new week, and all 51 came back onto Good leads and the
// Call list — "they're all in the send-out one"). They stay off every other page until marked sent, then Sent out keeps them.
export function pendingSendout(batches = [], week = sendoutWeek()) {
  return [...new Set(batches.filter((b) => !b.sent_at && String(b.week) <= week).flatMap((b) => b.companies || []))];
}

export function inBatches(batches = []) {
  const seen = new Set();
  for (const b of batches) for (const n of [...(b.companies || []), ...(b.skipped || []), ...(b.hand || [])]) seen.add(n);
  return seen;
}

// The week's companies: his good leads in the Top 20 order (stars, score, owner, size, why now), not contacted, not
// out, not in an earlier batch (or swapped out of this one), not already sent a gift from the Mail list, one per group,
// and passing `sendoutCheck` (its address, recent accounts, FX decided here) — the next best comes in instead.
export function sendoutPick(rows = [], marks = {}, { contacted = {}, batches = [], keep = [], n = SENDOUT.n, shared = {}, today = Date.now(), addresses = {} } = {}) {
  const used = inBatches(batches);
  const gifted = (num) => marks.lists?.[num]?.list === "post" && marks.lists[num]?.seq?.gift;
  const ranked = topGoodLeads(goodLeadsList(rows, marks), { contacted }, { ...TOP_GOOD, n: Infinity });
  const byNumber = new Map(rows.map((r) => [r.company_number, r]));
  const picked = keep.filter((num) => byNumber.has(num));
  const groups = new Set(picked.map((num) => groupKey(byNumber.get(num))));
  for (const x of ranked) {
    if (picked.length >= n) break;
    const num = x.r.company_number;
    if (picked.includes(num) || used.has(num) || gifted(num) || isOut(x.r)) continue;
    if (sendoutCheck(x.r, { shared: Number(shared[num]) || 0, today, to: addresses[num] || null }).length) continue;
    const g = groupKey(x.r);
    if (groups.has(g)) continue;
    groups.add(g);
    picked.push(num);
  }
  return picked;
}

// The registered office in the Cedar sheet's columns. The rows carry it as one line ("Unit 3, Harbour Trade
// Park, Mill Lane Industrial Estate, Chepstow, Monmouthshire") plus the postcode: the county and
// country go, the town is the last part left, and a short "Unit 3" / "Suite 302" / "6" joins the street after it.
const COUNTIES = new Set([
  "bedfordshire", "berkshire", "buckinghamshire", "cambridgeshire", "cheshire", "city of london", "cornwall", "county durham",
  "cumbria", "derbyshire", "devon", "dorset", "east riding of yorkshire", "east sussex", "essex", "gloucestershire", "greater london",
  "greater manchester", "hampshire", "herefordshire", "hertfordshire", "isle of wight", "kent", "lancashire", "leicestershire",
  "lincolnshire", "merseyside", "middlesex", "norfolk", "north yorkshire", "northamptonshire", "northumberland", "nottinghamshire",
  "oxfordshire", "rutland", "shropshire", "somerset", "south yorkshire", "staffordshire", "suffolk", "surrey", "tyne and wear",
  "tyne & wear", "warwickshire", "west midlands", "west sussex", "west yorkshire", "wiltshire", "worcestershire", "avon", "cleveland",
  "humberside", "herts", "hants", "lancs", "notts", "northants", "glos", "oxon", "bucks", "beds", "berks", "wilts", "worcs", "cambs",
  "leics", "lincs", "staffs", "w yorks", "s yorks", "n yorks", "isle of anglesey", "anglesey", "gwynedd", "conwy", "denbighshire",
  "flintshire", "powys", "ceredigion", "pembrokeshire", "carmarthenshire", "neath port talbot", "vale of glamorgan", "glamorgan",
  "mid glamorgan", "south glamorgan", "west glamorgan", "rhondda cynon taf", "monmouthshire", "clwyd", "dyfed", "gwent",
  "aberdeenshire", "angus", "argyll and bute", "ayrshire", "north ayrshire", "south ayrshire", "east ayrshire", "clackmannanshire",
  "dumfries and galloway", "dunbartonshire", "east dunbartonshire", "west dunbartonshire", "east lothian", "midlothian",
  "west lothian", "lothian", "fife", "highland", "inverclyde", "lanarkshire", "north lanarkshire", "south lanarkshire", "moray",
  "perth and kinross", "perthshire", "renfrewshire", "east renfrewshire", "scottish borders", "stirlingshire",
  "county antrim", "co antrim", "co. antrim", "county armagh", "co armagh", "county down", "co down", "co. down", "county fermanagh",
  "county londonderry", "co londonderry", "county tyrone", "co tyrone",
]);
const COUNTRY = /^(england|wales|scotland|northern ireland|united kingdom|uk|u\.k\.|great britain|gb)$/i;
const SHORT_FIRST = /^(unit|suite|flat|floor|apartment|office|room|\d+[a-z]?(-\d+[a-z]?)?)\b/i;
export function splitAddress(r = {}) {
  const postcode = String(r.postcode || "").trim().toUpperCase();
  const squash = (s) => s.toUpperCase().replace(/\s+/g, "");
  let parts = String(r.registered_address || "").split(",").map((p) => p.trim()).filter(Boolean)
    .filter((p) => !COUNTRY.test(p) && (!postcode || squash(p) !== squash(postcode)));
  parts = parts.filter((p, i) => i === 0 || p.toLowerCase() !== parts[i - 1].toLowerCase());   // CH repeats the premises in line 1
  const careOf = parts[0] && /^(c\/o|care of)\b/i.test(parts[0]) ? parts.shift() : "";
  if (parts.length > 2 && COUNTIES.has(parts[parts.length - 1].toLowerCase())) parts.pop();
  const city = parts.length > 1 ? parts.pop() : "";
  if (parts.length > 2 && SHORT_FIRST.test(parts[0]) && parts[0].length <= 12) parts.splice(0, 2, `${parts[0]}, ${parts[1]}`);
  return { care_of: careOf, line1: parts[0] || "", line2: parts.slice(1).join(", "), city, postcode };
}

// Why an address may not reach the team: {kind, text} each.
export function addressFlags(r = {}, { shared = 0, rules = SENDOUT } = {}) {
  const flags = [];
  const a = splitAddress(r);
  if (!a.line1 && !a.city) flags.push({ kind: "none", text: "No registered office on file — look it up on Companies House" });
  if (a.care_of) flags.push({ kind: "care_of", text: `Registered care of ${a.care_of.replace(/^(c\/o|care of)\s*/i, "")} — probably their accountant; use the trading address` });
  if (/\bp\.?\s?o\.?\s+box\b/i.test(r.registered_address || "")) flags.push({ kind: "po_box", text: "A PO box — use the trading address" });
  if (shared >= rules.sharedMin) {
    flags.push({ kind: "shared", text: `${shared.toLocaleString("en-GB")} companies are registered at this postcode — probably an accountant's or a registered-office service; check where the team works` });
  }
  return flags;
}

// "ACME TEXTILES LIMITED" -> "Acme Textiles Limited" (a name in capitals only; others are kept as filed).
const SMALL = new Set(["and", "of", "the", "for", "in", "on", "at", "to", "&"]);
export function companyLabel(name = "") {
  const s = String(name).trim();
  if (s !== s.toUpperCase()) return s;
  return s.split(/\s+/).map((w, i) => {
    const lower = w.toLowerCase();
    if (i > 0 && SMALL.has(lower)) return lower;
    if (/^\(?(PLC|LLP|LLC|UK|U\.K\.)\)?$/.test(w) || /[\d.]/.test(w) || w.replace(/[^A-Z]/g, "").length <= 2) return w;
    return lower.replace(/(^|[-(/'])([a-z])/g, (m, p, c) => p + c.toUpperCase());
  }).join(" ");
}
// The team the gift's message names: the company as people say it, deal vehicles dropped ("Falcon Topco" -> "Falcon").
export const teamName = (name = "") => naturalCompany(name).replace(/\s+(?:topco|bidco|midco|holdco)$/i, "").trim();

// The card's message: {first_name}, {team} and {owner_first} filled in; a missing first name stays as a placeholder.
export const DEFAULT_MESSAGE = "Dear {first_name},\n\nA little something from Investec Bank before the holidays — hopefully it makes a busy December a "
  + "little sweeter for you and the wider {team} team.\n\nLooking forward to hopefully catching up soon.\n\nBest wishes,\n{owner_first}";
export function fillMessage(template = DEFAULT_MESSAGE, { first = "", team = "", owner = "" } = {}) {
  return String(template || DEFAULT_MESSAGE)
    .replaceAll("{first_name}", first.trim() || "[First name]")
    .replaceAll("{team}", team.trim() || "[company]")
    .replaceAll("{owner_first}", owner.trim().split(/\s+/)[0] || "[your name]");
}

// The Cedar send outs sheet, column for column.
export const CEDAR_COLUMNS = [
  ["owner", "Owner (Sales Person)"], ["owner_email", "Owners email address"], ["owner_phone", "Owners telephone number"],
  ["first_name", "First Name"], ["last_name", "Last Name"], ["company_name", "Company Name"], ["address_1", "Address 1"],
  ["address_2", "Address 2"], ["postcode", "Postcode"], ["city", "City"], ["gift", "Gift"], ["message", "Message to be included"],
];
// The address a gift goes to: the one he saved for the company (`to`, from the Send-out tab), else its registered office.
export function sendTo(r = {}, to = null) {
  if (to?.address_1) return { line1: to.address_1, line2: to.address_2 || "", city: to.city || "", postcode: to.postcode || "", saved: true, note: to.note || "" };
  const a = splitAddress(r);
  return { line1: a.line1, line2: a.line2, city: a.city, postcode: a.postcode, care_of: a.care_of, saved: false, note: "" };
}
export function cedarRow(r, { owner = "", email = "", phone = "", gift = "", template = DEFAULT_MESSAGE, first = "", last = "", message = "", to = null } = {}) {
  const a = sendTo(r, to);
  return {
    owner, owner_email: email, owner_phone: phone, first_name: first.trim(), last_name: last.trim(),
    company_name: to?.company_name || companyLabel(r.company_name), address_1: a.line1, address_2: a.line2, postcode: a.postcode, city: a.city, gift,
    message: message || fillMessage(template, { first, team: to?.team || teamName(r.company_name), owner }),
  };
}

// Leads he adds to the send-out himself (Zac, 29 Dec 2026: "on today's leads add an add to send out button and add all
// the leads we have added today to that"): onto this week's list, or next week's once this week's gifts are marked sent
// (Wednesday's pick then goes on top of them). They stay on: the re-check flags a doubtful address, never swaps them.
export function chooseWeek(batches = [], week = sendoutWeek()) {
  return batches.find((b) => b.week === week)?.sent_at ? addWeeks(week, 1) : week;
}
// every company on a send-out already: sent, or on a list not yet sent (this week's, or next week's he added to)
export function onSendoutAlready(batches = []) {
  return new Set([...sentOut(batches).keys(), ...batches.filter((b) => !b.sent_at).flatMap((b) => b.companies || [])]);
}
// the leads he marked good today (one at a time, not a pasted list), not on a send-out already
export function goodMarkedToday(verdicts = {}, batches = [], today = new Date().toISOString().slice(0, 10)) {
  const already = onSendoutAlready(batches);
  return Object.entries(verdicts).filter(([n, v]) => v?.verdict === "good" && !v.bulk && String(v.at || "").startsWith(today) && !already.has(n))
    .map(([n]) => n);
}
