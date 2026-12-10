// Turns Indic-script speech (Devanagari, Bengali, Gurmukhi, Gujarati, Tamil,
// Telugu, Kannada, Malayalam) into rough Latin so one set of rules reads them all.
// The Unicode Indic blocks share the same layout, so one offset table covers all.

const BLOCK_START = 0x0900;
const BLOCK_END = 0x0d7f;

const VOWELS = {
  0x05: 'a', 0x06: 'aa', 0x07: 'i', 0x08: 'ii', 0x09: 'u', 0x0a: 'uu', 0x0b: 'ri',
  0x0e: 'e', 0x0f: 'e', 0x10: 'ai', 0x12: 'o', 0x13: 'o', 0x14: 'au',
};

const CONSONANTS = {
  0x15: 'k', 0x16: 'kh', 0x17: 'g', 0x18: 'gh', 0x19: 'ng',
  0x1a: 'ch', 0x1b: 'chh', 0x1c: 'j', 0x1d: 'jh', 0x1e: 'ny',
  0x1f: 't', 0x20: 'th', 0x21: 'd', 0x22: 'dh', 0x23: 'n',
  0x24: 't', 0x25: 'th', 0x26: 'd', 0x27: 'dh', 0x28: 'n', 0x29: 'n',
  0x2a: 'p', 0x2b: 'ph', 0x2c: 'b', 0x2d: 'bh', 0x2e: 'm',
  0x2f: 'y', 0x30: 'r', 0x31: 'r', 0x32: 'l', 0x33: 'l', 0x34: 'l', 0x35: 'v',
  0x36: 'sh', 0x37: 'sh', 0x38: 's', 0x39: 'h',
  0x58: 'q', 0x59: 'kh', 0x5a: 'gh', 0x5b: 'z', 0x5c: 'r', 0x5d: 'rh', 0x5e: 'f', 0x5f: 'y',
};

const MATRAS = {
  0x3e: 'aa', 0x3f: 'i', 0x40: 'ii', 0x41: 'u', 0x42: 'uu', 0x43: 'ri',
  0x46: 'e', 0x47: 'e', 0x48: 'ai', 0x4a: 'o', 0x4b: 'o', 0x4c: 'au', 0x57: 'au',
};

const VIRAMA = 0x4d;
const NUKTA = 0x3c;
const SIGNS = { 0x01: 'n', 0x02: 'n', 0x03: 'h' };

// Hindi, Marathi and Bengali drop the silent "a" at the end of a word (रमेश = ramesh).
// Telugu keeps it (లెక్క = lekka), Tamil marks silence with a virama anyway.
// Which scripts do this is set by each language pack (meta.dropsFinalA).
const DROPS_FINAL_A = new Set(Object.values(require('./langs').PACKS)
  .filter((p) => p.meta.dropsFinalA && p.meta.block)
  .map((p) => Number(p.meta.block)));

function offsetOf(code) {
  return (code - BLOCK_START) % 0x80;
}

function blockOf(code) {
  return code - offsetOf(code);
}

function isIndic(code) {
  return code >= BLOCK_START && code <= BLOCK_END;
}

function isLetter(code) {
  return isIndic(code) && (offsetOf(code) in CONSONANTS || offsetOf(code) in VOWELS);
}

function transliterate(text) {
  const chars = Array.from(String(text || ''));
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    const code = chars[i].codePointAt(0);
    if (!isIndic(code)) {
      out += chars[i] === '।' || chars[i] === '॥' ? ' ' : chars[i];
      continue;
    }
    const off = offsetOf(code);
    if (off === 0x64 || off === 0x65) { out += ' '; continue; } // danda
    if (off >= 0x66 && off <= 0x6f) { out += String(off - 0x66); continue; } // digits
    if (off in VOWELS) { out += VOWELS[off]; continue; }
    if (off in SIGNS) { out += SIGNS[off]; continue; }
    if (off === 0x4e && blockOf(code) === 0x0980) { out += 't'; continue; } // Bengali ৎ
    if (off === 0x70 && blockOf(code) === 0x0a00) { out += 'n'; continue; } // Gurmukhi tippi ੰ
    if (blockOf(code) === 0x0d00 && off >= 0x7a && off <= 0x7f) { out += 'nnrllk'[off - 0x7a]; continue; } // Malayalam chillu ൺ ൻ ർ ൽ ൾ ൿ
    if (!(off in CONSONANTS)) continue;

    out += CONSONANTS[off];
    let j = i + 1;
    while (j < chars.length && offsetOf(chars[j].codePointAt(0)) === NUKTA && isIndic(chars[j].codePointAt(0))) j++;
    const next = j < chars.length ? chars[j].codePointAt(0) : null;
    const nextOff = next !== null && isIndic(next) ? offsetOf(next) : null;

    if (nextOff === VIRAMA) {
      i = j;
    } else if (nextOff !== null && nextOff in MATRAS) {
      out += MATRAS[nextOff];
      i = j;
    } else {
      const endOfWord = next === null || !isLetter(next) && !(nextOff in SIGNS);
      if (!(endOfWord && DROPS_FINAL_A.has(blockOf(code)))) out += 'a';
      i = j - 1;
    }
  }
  return out;
}

// One spelling per sound, so "udhaar", "udhar" and "उधार" all become "udhar".
function normalize(text) {
  return transliterate(text)
    .toLowerCase()
    .replace(/(\d),(?=\d)/g, '$1')
    .replace(/[₹,]/g, ' ')
    .replace(/(\d)\s*(rs|rupees?|rupay[ae]?)\b/g, '$1 ')
    .replace(/[^a-z0-9\s?]/g, ' ')
    .replace(/w/g, 'v')
    .replace(/(ch|sh|th|dh|kh|gh|ph|bh|jh)\1/g, '$1')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

// Consonant outline used to match names across scripts: "Ramesh", "रमेश", "రమేష్" -> "rms".
function skeleton(word) {
  return normalize(word).replace(/[^a-z]/g, '').replace(/h/g, '').replace(/[aeiouy]/g, '');
}

module.exports = { transliterate, normalize, skeleton };
