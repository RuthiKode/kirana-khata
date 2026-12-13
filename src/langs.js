// Language registry. Each language is one JSON pack in public/lang/<code>.json
// (UI text, spoken replies, words for understanding speech, examples, tour).
// To add a language: write its pack and add its code below. Nothing else changes.
//
// Packs are require()d one by one, not read from a folder, so serverless
// bundlers always ship them with the code.

const PACKS = {
  en: require('../public/lang/en.json'),
  hi: require('../public/lang/hi.json'),
  te: require('../public/lang/te.json'),
  mr: require('../public/lang/mr.json'),
  ta: require('../public/lang/ta.json'),
  bn: require('../public/lang/bn.json'),
  kn: require('../public/lang/kn.json'),
  ml: require('../public/lang/ml.json'),
  gu: require('../public/lang/gu.json'),
  pa: require('../public/lang/pa.json'),
};

// Same words as English; only the speech recogniser's accent differs.
PACKS['en-gb'] = { ...PACKS.en, meta: { ...PACKS.en.meta, code: 'en-gb', name: 'English (UK)', english: 'UK English', speech: 'en-GB' } };

const CODES = Object.keys(PACKS);
const DEFAULT = 'en';

function pack(code) {
  return PACKS[code] || PACKS[DEFAULT];
}

// What the browser needs to list languages before it loads a full pack.
function list() {
  return CODES.map((code) => {
    const { name, english, speech, scriptRange, sample, nativeReviewed } = PACKS[code].meta;
    return { code, name, english, speech, scriptRange, sample, nativeReviewed };
  });
}

module.exports = { PACKS, CODES, DEFAULT, pack, list };
