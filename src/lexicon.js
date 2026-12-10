// Builds one lexicon from every language pack, so a sentence is understood
// whatever mix of languages and scripts the shopkeeper uses ("Ramesh ki 200
// credit lo raayi"). Words are written in packs in any script and normalised
// to the same rough Latin the parser reads.
//
// Keyword syntax in packs: "word" whole word, "word*" starts with, "*word*" anywhere.

const { PACKS } = require('./langs');
const { normalize } = require('./translit');

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function pattern(entry) {
  const raw = String(entry).trim();
  const anyStart = raw.startsWith('*');
  const anyEnd = raw.endsWith('*');
  let core = normalize(raw.replace(/^\*|\*$/g, ''));
  // A stem written in an Indic script keeps its inherent "a" ("ನೆನಪ" -> "nenapa"),
  // which would stop it matching "nenapisu". Stems match without it.
  if (anyEnd && /[^\x00-\x7f]/.test(raw) && core.length > 3) core = core.replace(/a$/, '');
  if (!core) return null;
  return new RegExp(`${anyStart ? '' : '\\b'}${escape(core)}${anyEnd ? '' : '\\b'}`);
}

function wordSet(lists) {
  return new Set(lists.flat().map((w) => normalize(String(w))).filter(Boolean));
}

function wordRegex(lists) {
  const words = [...wordSet(lists)].sort((a, b) => b.length - a.length).map(escape);
  return new RegExp(`\\b(${words.join('|')})\\b`);
}

function numberMap(maps) {
  const out = Object.create(null);
  for (const m of maps) for (const [k, v] of Object.entries(m || {})) {
    const key = normalize(k);
    if (key) out[key] = v;
  }
  return out;
}

const lex = Object.values(PACKS).map((p) => p.lexicon);
const INTENTS = ['undo', 'summary', 'remind', 'dues', 'balance', 'credit', 'payment', 'limit'];

const KEYWORDS = Object.fromEntries(INTENTS.map((intent) => {
  const seen = new Set();
  const res = [];
  for (const l of lex) for (const e of l.intents?.[intent] || []) {
    const re = pattern(e);
    if (re && !seen.has(re.source)) { seen.add(re.source); res.push(re); }
  }
  return [intent, res];
}));

const num = (k) => lex.map((l) => l.numbers?.[k]);
const gram = (k) => lex.map((l) => l.grammar?.[k] || []);

const NUMBERS = {
  units: numberMap(num('units')),
  hundreds: wordSet(num('hundreds').map((x) => x || [])),
  thousands: wordSet(num('thousands').map((x) => x || [])),
  lakhs: wordSet(num('lakhs').map((x) => x || [])),
  fractions: numberMap(num('fractions')),
  modifiers: numberMap(num('modifiers')),
  ambiguous: wordSet(num('ambiguous').map((x) => x || [])),
  ambiguousMultipliers: wordSet(num('ambiguousMultipliers').map((x) => x || [])),
};

const GRAMMAR = {
  // Longest first, so "nunchi" is tried before "ni".
  suffixes: [...wordSet(gram('suffixes'))].sort((a, b) => b.length - a.length),
  stopwords: wordSet(gram('stopwords')),
  yes: wordRegex(gram('yes')),
  no: wordRegex(gram('no')),
  first: wordRegex(gram('first')),
  second: wordRegex(gram('second')),
  // Spoken filler ("umm", "arre") and self-correction words ("200 nahi 250").
  fillers: wordSet(gram('fillers')),
  corrections: wordSet(gram('corrections')),
};

module.exports = { KEYWORDS, NUMBERS, GRAMMAR, pattern };
