// Reads amounts spoken as digits or as number words in any language that has a
// pack, after normalize() has turned them into Latin. "200", "do sau", "rendu
// vandalu", "iru nuru", "ಇನ್ನೂರು" and "two hundred" all give 200. The number
// words themselves live in each pack's lexicon.numbers.

const { NUMBERS } = require('./lexicon');

const UNITS = NUMBERS.units;
const HUNDREDS = NUMBERS.hundreds;
const THOUSANDS = NUMBERS.thousands;
const LAKHS = NUMBERS.lakhs;
// Fractions: "dhai sau" = 250, "dedh hazar" = 1,500. They only count before a
// hundred/thousand word. Modifiers: "sadhe teen sau" = 350, "sava sau" = 125.
const FRACTIONS = NUMBERS.fractions;
const MODIFIERS = NUMBERS.modifiers;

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
const AMBIGUOUS_UNITS = NUMBERS.ambiguous;
const AMBIGUOUS_MULTIPLIERS = NUMBERS.ambiguousMultipliers;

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

// Keep spoken groups ("two hundred fifty") together, but split adjacent digits.
function amountsIn(rawTokens) {
  const tokens = rawTokens.flatMap(splitCompound);
  const groups = [];
  for (let i = 0; i < tokens.length; i++) {
    if (!countsAsNumber(tokens, i)) continue;
    const start = i;
    while (i + 1 < tokens.length && countsAsNumber(tokens, i + 1)
      && !(/^\d+$/.test(tokens[i]) && /^\d+$/.test(tokens[i + 1]))) i++;
    groups.push({ start, end: i, amount: parseAmount(tokens.slice(start, i + 1)) });
  }
  return { tokens, groups };
}

// "2 kilo chawal", "ek packet", "phone 2": counts and model numbers, not money.
const UNIT_RE = /^(?:kilos?|kg|kgs|gram|grams|gm|litres?|liters?|litar|litr|ltr|pakets?|packets?|paiket|pakit|dozen|darjan|darzan|botles?|botal|pis|pieces?|bori|baje|bajke|sal|years?)$/;
const MODEL_RE = /^(?:phone|fon|mobile|model|size|umar|age)$/;

function dropQuantities(tokens) {
  const drop = new Set();
  tokens.forEach((token, i) => {
    if (UNIT_RE.test(token) && i > 0 && isNumberWord(tokens[i - 1])) drop.add(i - 1).add(i);
    else if (MODEL_RE.test(token) && /^\d{1,2}$/.test(tokens[i + 1] || '')) drop.add(i + 1);
  });
  return tokens.filter((_, i) => !drop.has(i));
}

module.exports = { parseAmount, isNumberWord, amountsIn, dropQuantities };
