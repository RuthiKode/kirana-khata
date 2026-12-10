// Reads amounts spoken as digits or as number words in Hindi, Marathi, Bengali,
// Telugu, Tamil and English, after normalize() has turned them into Latin.
// "200", "do sau", "rendu vandalu", "iru nuru" and "two hundred" all give 200.

const { normalize } = require('./translit');

// Keys go through the same normalizer as speech, so "two" and "tvo" always agree.
const normalizeKeys = (obj) => Object.assign(Object.create(null), ...Object.entries(obj).map(([k, v]) => ({ [normalize(k)]: v })));
const normalizeSet = (words) => new Set(words.map(normalize));

const UNITS = normalizeKeys({
  // English
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  // Hindi
  ek: 1, do: 2, tin: 3, char: 4, panch: 5, pach: 5, che: 6, chhe: 6, chah: 6, sat: 7,
  ath: 8, nau: 9, das: 10, gyarah: 11, barah: 12, pandrah: 15, bis: 20, pachis: 25,
  tis: 30, chalis: 40, pachas: 50, satar: 70, asi: 80, nabe: 90,
  // Marathi
  don: 2, saha: 6, daha: 10, vis: 20, panas: 50,
  // Bengali
  dui: 2, choy: 6, dosh: 10, kuri: 20,
  // Telugu
  okati: 1, rendu: 2, mudu: 3, nalugu: 4, aidu: 5, aru: 6, edu: 7, enimidi: 8,
  tomidi: 9, padi: 10, iravai: 20, mupai: 30, nalabhai: 40, yabhai: 50,
  // Tamil
  onru: 1, oru: 1, irandu: 2, iru: 2, munru: 3, nalu: 4, aindu: 5, ainthu: 5, pathu: 10,
});

const HUNDREDS = normalizeSet(['hundred', 'sau', 'so', 'sho', 'she', 'shambhar', 'vanda', 'vandalu', 'vandala', 'nuru', 'noru']);
const THOUSANDS = normalizeSet(['thousand', 'hajar', 'hazar', 'veyi', 'vela', 'ayiram', 'aiyiram']);
const LAKHS = normalizeSet(['lakh', 'lac', 'laksh', 'laksha']);

// Hindi/Marathi fractions: "dhai sau" = 250, "dedh hazar" = 1,500. They only
// count before a hundred/thousand word, like the ambiguous units below.
const FRACTIONS = normalizeKeys({ dhai: 2.5, dhaai: 2.5, adhai: 2.5, dedh: 1.5, derh: 1.5, didh: 1.5 });
// "sadhe teen sau" = 350, "sava sau" = 125, "paune do sau" = 175.
const MODIFIERS = normalizeKeys({ sadhe: 0.5, sade: 0.5, sava: 0.25, sawa: 0.25, paune: -0.25, pone: -0.25 });

function isNumberWord(token) {
  return /^\d+$/.test(token) || Object.hasOwn(UNITS, token) || HUNDREDS.has(token) || THOUSANDS.has(token) || LAKHS.has(token)
    || Object.hasOwn(FRACTIONS, token) || Object.hasOwn(MODIFIERS, token);
}

// Tamil and Telugu often join "two" and "hundred" into one word ("irunuru").
function splitCompound(token) {
  if (isNumberWord(token)) return [token];
  for (const m of [...HUNDREDS, ...THOUSANDS]) {
    const head = token.slice(0, -m.length);
    if (token.endsWith(m) && head && (head in UNITS || /^\d+$/.test(head))) return [head, m];
  }
  return [token];
}

// Number words that are also everyday words: "likh do" (write it), "so" (English),
// "sat" (Hindi "saath"), "edu"/"aru" (Telugu verbs). They only count as numbers
// when a "hundred/thousand" word sits next to them ("do sau", "so" after "do").
const AMBIGUOUS_UNITS = normalizeSet(['do', 'sat', 'che', 'edu', 'aru', 'oru', 'nau', 'ath', 'tin', 'das']);
const AMBIGUOUS_MULTIPLIERS = normalizeSet(['so', 'she']);

function isMultiplier(token) {
  return HUNDREDS.has(token) || THOUSANDS.has(token) || LAKHS.has(token);
}

function countsAsNumber(tokens, i) {
  const token = tokens[i];
  if (!isNumberWord(token)) return false;
  if (AMBIGUOUS_UNITS.has(token) || Object.hasOwn(FRACTIONS, token)) return i + 1 < tokens.length && isMultiplier(tokens[i + 1]);
  if (Object.hasOwn(MODIFIERS, token)) return i + 1 < tokens.length && countsAsNumber(tokens, i + 1);
  if (AMBIGUOUS_MULTIPLIERS.has(token)) return i > 0 && isNumberWord(tokens[i - 1]);
  return true;
}

// Returns the first spoken amount in the token list, or null.
function parseAmount(rawTokens) {
  const tokens = rawTokens.flatMap(splitCompound);
  let total = 0;
  let current = 0;
  let seen = false;
  let modifier = 0; // from "sadhe", "sava", "paune": applies to the next number
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (!countsAsNumber(tokens, i)) {
      if (seen) break;
      continue;
    }
    seen = true;
    if (Object.hasOwn(MODIFIERS, token)) { modifier = MODIFIERS[token]; continue; }
    if (/^\d+$/.test(token)) current += Number(token) + modifier;
    else if (token in UNITS) current += UNITS[token] + modifier;
    else if (Object.hasOwn(FRACTIONS, token)) current += FRACTIONS[token];
    else if (HUNDREDS.has(token)) current = (current || 1 + modifier) * 100;
    else if (THOUSANDS.has(token)) { total += (current || 1 + modifier) * 1000; current = 0; }
    else if (LAKHS.has(token)) { total += (current || 1 + modifier) * 100000; current = 0; }
    modifier = 0;
  }
  const amount = Math.round(total + current);
  return seen && amount > 0 ? amount : null;
}

module.exports = { parseAmount, isNumberWord };
