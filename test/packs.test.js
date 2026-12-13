// Every language pack must be complete enough to ship. Adding a language is one
// pack file; this test tells you what it is missing.

const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'khata-packs-'));
delete process.env.ANTHROPIC_API_KEY;

const { PACKS, CODES, DEFAULT } = require('../src/langs');
const { parse } = require('../src/parser');
const { parseAmount } = require('../src/numbers');
const { normalize } = require('../src/translit');
const { replies } = require('../src/replies');

const en = PACKS[DEFAULT];

for (const code of CODES) {
  const p = PACKS[code];

  test(`${code}: meta has a speech locale and script range`, () => {
    assert.strictEqual(p.meta.code, code);
    assert.match(p.meta.speech, /^[a-z]{2}-(IN|GB)$/);
    assert.ok(new RegExp(`[${p.meta.scriptRange}]`));
    assert.ok(p.meta.name && p.meta.english && p.meta.sample);
  });

  test(`${code}: every UI label and spoken reply exists`, () => {
    const missingUi = Object.keys(en.ui).filter((k) => !p.ui[k]);
    const missingReplies = Object.keys(en.replies).filter((k) => !p.replies[k]);
    assert.deepStrictEqual(missingUi, [], `missing UI labels: ${missingUi.join(', ')}`);
    assert.deepStrictEqual(missingReplies, [], `missing replies: ${missingReplies.join(', ')}`);
    for (const [k, v] of Object.entries(p.replies)) {
      const slots = (en.replies[k].match(/\{\w+\}/g) || []).sort().join();
      assert.strictEqual((v.match(/\{\w+\}/g) || []).sort().join(), slots, `${k}: slots must match English`);
    }
  });

  test(`${code}: replies render without leftover {slots}`, () => {
    const r = replies(code);
    for (const out of [r.credit('Ramesh', 200, 650), r.overLimit('Ramesh', 2150, 2000), r.readBack('Ramesh', 'payment', 250), r.choose('Anil', ['Anil Kumar', 'Anil Sharma'])]) {
      assert.doesNotMatch(String(out), /\{\w+\}/, String(out));
    }
  });

  test(`${code}: has yes/no words and the tour`, () => {
    assert.ok(p.lexicon.grammar.yes.length && p.lexicon.grammar.no.length);
    assert.strictEqual(p.tour.length, 3);
  });

  test(`${code}: every "Try saying" example is understood`, () => {
    for (const ex of p.examples) assert.notStrictEqual(parse(ex).intent, 'unknown', ex);
  });
}

test('new-language amounts: Kannada, Malayalam, Gujarati, Punjabi', () => {
  const amt = (s) => parseAmount(normalize(s).split(' '));
  assert.strictEqual(amt('ಇನ್ನೂರು'), 200);
  assert.strictEqual(amt('ಐದು ನೂರು'), 500);
  assert.strictEqual(amt('അഞ്ഞൂറ്'), 500);
  assert.strictEqual(amt('બસો'), 200);
  assert.strictEqual(amt('અઢી સો'), 250);
  assert.strictEqual(amt('ਪੰਜ ਸੌ'), 500);
  // Short number words never turn an everyday word into an amount.
  assert.strictEqual(amt('Ramesh took 200 on credit'), 200);
});
