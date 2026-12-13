// Rule-based understanding of what the shopkeeper said. Works with no API key.
// Input: the raw transcript (any script). Output: { intent, amount, tokens }.
// Intents: credit, payment, balance, dues, remind, summary, undo, limit, unknown.
// `fallback` is true when an amount was heard but no udhaar/payment word: the
// engine reads such entries back before saving them.

const { normalize, skeleton } = require('./translit');
const { parseAmount, isNumberWord, dropQuantities } = require('./numbers');

// Words come from every language pack (lexicon.js), so one parser reads all
// languages and code-mixed speech. Matched against normalised Latin text.
const { KEYWORDS, GRAMMAR } = require('./lexicon');

const YES = GRAMMAR.yes;
const NO = GRAMMAR.no;
const FIRST = GRAMMAR.first;
const SECOND = GRAMMAR.second;
// Words that are never a customer's name.
const STOPWORDS = GRAMMAR.stopwords;
// Case endings glued to names ("rameshki", "rameshla", "rameshinte"), longest first.
const SUFFIXES = GRAMMAR.suffixes;

const ALL_KEYWORDS = Object.values(KEYWORDS).flat();

function hasAny(text, patterns) {
  return patterns.some((p) => p.test(text));
}

function stripSuffixes(token) {
  for (const s of SUFFIXES) {
    if (token.length > s.length + 2 && token.endsWith(s)) return token.slice(0, -s.length);
  }
  return token;
}

// ---------- Speech cleanup ----------
// Spoken sentences are not typed ones. Before reading the intent we tidy what
// people actually say, the way a dictation tool would:
//   "2k", "1.5 lakh", "2.5 hazar"     -> 2000, 150000, 2500
//   "umm", "arre", "matlab" (fillers)  -> dropped
//   "200 nahi 250", "300 sorry 350"    -> 250, 350 (the speaker corrected themself)

const CURRENCY = new Set(['rupaye', 'rupay', 'rupe', 'rupee', 'rupees', 'rs', 'ru', 'rupai', 'rupayalu', 'taka', 'tk']);

function expandShorthand(text) {
  return String(text)
    .replace(/(\d+(?:\.\d+)?)\s*k\b/gi, (_, n) => String(Math.round(Number(n) * 1000)))
    .replace(/(\d+(?:\.\d+)?)\s*(?:lakhs?|lacs?)\b/gi, (_, n) => String(Math.round(Number(n) * 100000)))
    .replace(/(\d+\.\d+)\s*(?:hazar|hajar|thousand)\b/gi, (_, n) => String(Math.round(Number(n) * 1000)));
}

function dropCorrections(tokens) {
  const out = [...tokens];
  for (let i = 0; i < out.length; i++) {
    if (!GRAMMAR.corrections.has(out[i])) continue;
    // A number must follow soon after the correction word...
    const after = out.slice(i + 1, i + 4).some((t) => /^\d+$/.test(t) || isNumberWord(t));
    // ...and the amount being corrected sits right before it.
    let start = i;
    while (start > 0 && (CURRENCY.has(out[start - 1]) || /^\d+$/.test(out[start - 1]) || isNumberWord(out[start - 1]))) start -= 1;
    const before = out.slice(start, i).some((t) => /^\d+$/.test(t) || isNumberWord(t));
    if (after && before) {
      out.splice(start, i - start + 1);
      i = start - 1;
    }
  }
  return out;
}

function cleanTokens(text) {
  const tokens = normalize(expandShorthand(text)).replace(/\?/g, ' ').split(' ').filter(Boolean);
  return dropCorrections(tokens.filter((t) => !GRAMMAR.fillers.has(t)));
}

// Commands beyond the ledger verbs. Matched on normalised text, where doubled
// letters are collapsed ("poora" -> "pora", "hisaab" -> "hisab").
const SETTLE_RE = /\b(?:pora|pura|sara|sab) (?:(?:paisa|paise|udhar|baki|hisab) )?(?:(?:de )?(?:diya|die)|chuka|clear)|\bhisab (?:clear|saf|barabar|chukta)|\bsab chuka|\b(?:paid in ful|ful payment|cleared? (?:the )?(?:dues|acount|balance))\b|\bmota[mn] (?:(?:dabu|baki|apu) )?(?:ich?adu|ich?indi|katadu|katindi)/;
// "Don't write it" is an order, never an entry.
const REFUSE_RE = /\bmat (?:likh|dal|jod|ad|kar|chadha)|\b(?:likho|likhna|dalo|dalna|jodo) mat\b|\b(?:dont|don t|do not) (?:ad|write|record|save|put)\b|\brayak|\brayav?a?du\b/;
// "Ramesh ko 200 diye", "I gave Ramesh 200": the shop handed it over, so udhaar.
const SHOP_GAVE_RE = /\bko\b.*\b(?:diye|diya|die)\b|\bi (?:have )?gave\b|^gave\b|\bich?anu\b/;
const RETURNED_RE = /\bvapas\b|\blota(?:ye|ya|i|ye hai)?\b|\blautay/;
// "send Ramesh his bill", "hisaab bhejo": share the statement.
const SEND_RE = /\bbhej|\bsend\b|\bpamp(?:u|andi|inchu)/;
const BILL_RE = /\b(?:bil|statement)\b/; // "bill bhejo" shares; "bill kitna hai" asks
// "entry kar do" writes and "50 change diya" is loose coins, so neither alone edits.
const EDIT_RE = /\b(?:delete|badlo|badal|hatao|edit)\b|\bchange\b.*\bentry\b|\bentry\b.*\b(?:change|cancel)\b/;
const PHONE_WORD_RE = /\b(?:number|nambar|numbar|namber|nanbar|phone|fon|mobile|mobail|contact)\b/;
const ADD_RE = /\b(?:naya|nya|nev|kotha|kota) (?:grahak|customer|kastamar)\b|\bad (?:a )?customer\b|\b(?:grahak|customer) (?:jodo|jod do|ad|banao)\b/;
// Just "Add Ruthik" or "Ruthik ko add karo".
const ADD_NAME_RE = /^(?:please )?ad (?!entry|bil)[a-z]+(?: [a-z]+){0,2}$|^[a-z]+(?: [a-z]+)? ko (?:ad|jod|jodo)(?: karo| kar do| do)?$/;
const ADD_WORDS = new Set(['as', 'ko', 'kar', 'please', 'naya', 'nya', 'new', 'kotha', 'kota', 'grahak', 'customer', 'kastamar', 'add', 'a', 'jodo', 'jod', 'do', 'banao', 'karo', 'cherchu', 'cheyandi', 'hai', 'hain', 'called', 'named', 'name', 'nam'].map((w) => normalize(w)));

function parse(text) {
  const cleaned = cleanTokens(text);
  // A ten-digit mobile number, possibly spoken in pieces, is never an amount.
  const phone = cleaned.join(' ').replace(/(\d) (?=\d)/g, '$1').match(/(?<!\d)(?:91)?([6-9]\d{9})(?!\d)/)?.[1] || null;
  const isPhone = Boolean(phone) && PHONE_WORD_RE.test(cleaned.join(' '));
  const tokens = isPhone ? cleaned.filter((t) => !/^\d+$/.test(t) && !PHONE_WORD_RE.test(t)) : dropQuantities(cleaned);
  const quantity = !isPhone && tokens.length !== cleaned.length;
  const norm = tokens.join(' ');
  const amount = isPhone ? null : parseAmount(tokens);
  const negated = tokens.some((t) => GRAMMAR.corrections.has(t) || t === 'nahin' || t === 'nahi');
  const isQuestion = /\?/.test(text) || hasAny(norm, KEYWORDS.balance);

  let intent = 'unknown';
  let fallback = false;
  if (isPhone) intent = 'phone';
  else if (!amount && (ADD_RE.test(norm) || ADD_NAME_RE.test(norm))) intent = 'add';
  else if (!amount && !negated && SETTLE_RE.test(norm)) intent = 'settle';
  else if (amount && hasAny(norm, KEYWORDS.limit)) intent = 'limit';
  else if (hasAny(norm, KEYWORDS.undo) && !amount) intent = 'undo';
  else if (!amount && (SEND_RE.test(norm) || (BILL_RE.test(norm) && !isQuestion))) intent = 'remind';
  else if (hasAny(norm, KEYWORDS.summary) && !amount) intent = 'summary';
  else if (hasAny(norm, KEYWORDS.remind) && !amount) intent = 'remind';
  else if (amount && hasAny(norm, KEYWORDS.credit)) intent = 'credit';
  else if (amount && hasAny(norm, KEYWORDS.payment)) intent = 'payment';
  else if (amount) { intent = 'credit'; fallback = true; }
  else if (hasAny(norm, KEYWORDS.dues)) intent = 'dues';
  else if (isQuestion) intent = 'balance';

  // Money the shop handed over is udhaar, not a payment; money returned is a
  // payment. Both are read back, because the verb alone can point either way.
  if (amount && RETURNED_RE.test(norm) && !/\bko\b/.test(norm)) { intent = 'payment'; fallback = true; }
  else if (intent === 'payment' && SHOP_GAVE_RE.test(norm)) { intent = 'credit'; fallback = true; }

  // A 'no'/'nahi' left after cleanup ('Ramesh ne 200 nahi diye': did NOT pay)
  // means the sentence may be negated: read it back instead of saving it.
  if ((intent === 'credit' || intent === 'payment') && tokens.some((t) => GRAMMAR.corrections.has(t))) fallback = true;

  // A sentence with a quantity ("2 kilo ... 120") is read back before saving.
  if (quantity && (intent === 'credit' || intent === 'payment')) fallback = true;

  // Each word is tried with a case ending removed ("rameshki" -> "ramesh") and
  // as spoken, so a name that merely ends like a suffix ("Abdulla") still matches.
  const nameTokens = [...new Set(tokens
    .filter((t) => !isNumberWord(t) && t.length >= 2 && !STOPWORDS.has(t))
    .flatMap((t) => [stripSuffixes(t), t])
    .filter((t) => !STOPWORDS.has(t) && !ALL_KEYWORDS.some((re) => re.test(t)) && skeleton(t).length >= 2))];

  const newName = intent === 'add' ? tokens.filter((t) => !ADD_WORDS.has(t) && !GRAMMAR.fillers.has(t) && !GRAMMAR.stopwords.has(t)).join(' ') : null;

  const refused = REFUSE_RE.test(norm);
  const edit = EDIT_RE.test(norm);

  return { refused, edit, intent, amount, norm, tokens, nameTokens, fallback, quantity, phone: isPhone ? phone : null, newName };
}

function levenshtein(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

function partsOf(customer) {
  const names = [customer.name, ...(customer.aliases || [])];
  const parts = new Set();
  for (const n of names) for (const p of String(n).split(/\s+/)) {
    const sk = skeleton(p);
    if (sk.length >= 2) parts.add(sk);
  }
  return [...parts];
}

// Exact, one letter off, or the name with a case ending glued on
// ("रमेशने" -> "rameshane", "রমেশের" -> "ramesher" still match "Ramesh").
function similar(token, part) {
  if (token === part) return true;
  if (part.length >= 3 && token.startsWith(part) && token.length - part.length <= 3) return true;
  const a = token;
  const b = part;
  return Math.min(a.length, b.length) >= 4 && levenshtein(a, b) <= 1;
}

// Finds which customers the spoken words point to. More matching name parts wins,
// so "Ramesh Singh" beats "Ramesh Kumar" but plain "Ramesh" matches both.
function matchCustomers(nameTokens, customers) {
  const tokenSkeletons = nameTokens.map(skeleton);
  let best = [];
  let bestScore = 0;
  for (const c of customers) {
    const parts = partsOf(c);
    const score = parts.filter((p) => tokenSkeletons.some((t) => similar(t, p))).length;
    if (score > bestScore) { best = [c]; bestScore = score; }
    else if (score === bestScore && score > 0) best.push(c);
  }
  return best;
}

function pickOption(text, options) {
  const norm = normalize(text);
  const named = matchCustomers(parse(text).nameTokens, options);
  if (named.length === 1) return named[0];
  if (FIRST.test(norm)) return options[0];
  if (SECOND.test(norm)) return options[1] || null;
  return null;
}

function yesNo(text) {
  const norm = normalize(text);
  if (NO.test(norm)) return 'no';
  if (YES.test(norm)) return 'yes';
  return null;
}

function displayName(token) {
  const t = normalize(token);
  return t ? t[0].toUpperCase() + t.slice(1) : token;
}

// "exact" when a spoken word has the same outline as a name part, else "fuzzy"
// (one letter off, or a case ending glued on). Fuzzy matches are read back.
function matchQuality(nameTokens, customer) {
  const tokenSkeletons = nameTokens.map(skeleton);
  return partsOf(customer).some((p) => tokenSkeletons.includes(p)) ? 'exact' : 'fuzzy';
}

module.exports = { cleanTokens, matchQuality, parse, matchCustomers, pickOption, yesNo, displayName, levenshtein };
