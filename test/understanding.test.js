// Read-back safety and choosing among the browser's speech guesses.

const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'khata-understand-'));
delete process.env.ANTHROPIC_API_KEY;

const engine = require('../src/engine');
const store = require('../src/store');

test('an amount with no udhaar/payment word is read back, not saved', async () => {
  store.reset();
  const ask = await engine.handle('ramesh 200', 'hi');
  assert.strictEqual(ask.status, 'pending');
  assert.strictEqual(ask.pending.reason, 'readback');
  assert.match(ask.reply, /लिखूँ/);
  assert.strictEqual(store.balanceOf('c1'), 450);
  const yes = await engine.handle('haan', 'hi', ask.pending);
  assert.strictEqual(yes.status, 'done');
  assert.strictEqual(store.balanceOf('c1'), 650);
});

test('a clear sentence is saved straight away', async () => {
  store.reset();
  const res = await engine.handle('Ramesh ne 200 udhaar liye', 'hi');
  assert.strictEqual(res.status, 'done');
  assert.ok(res.transactionId);
});

test('speech guesses that disagree on the amount are read back', async () => {
  store.reset();
  const res = await engine.handle('रमेश ने 200 उधार लिए', 'hi', null, { alts: ['रमेश ने 250 उधार लिए'] });
  assert.strictEqual(res.pending?.reason, 'readback');
});

test('a better second guess is used when the first one is garbled', async () => {
  store.reset();
  const res = await engine.handle('arre bhai suno', 'en', null, { alts: ['Ramesh took 200 on credit'] });
  assert.strictEqual(res.status, 'done');
  assert.strictEqual(res.amount, 200);
  assert.strictEqual(res.customerId, 'c1');
});

test('a yes/no answer is taken from any guess', async () => {
  store.reset();
  const ask = await engine.handle('ramesh 200', 'en');
  const res = await engine.handle('yeast', 'en', ask.pending, { alts: ['yes'] });
  assert.strictEqual(res.status, 'done');
});

test('English is the default language for replies', async () => {
  store.reset();
  const res = await engine.handle('Sunita paid 100');
  assert.match(res.reply, /Got ₹100 from Sunita/);
});

test('replies come back in the new languages', async () => {
  store.reset();
  for (const [lang, text, word] of [['kn', 'ರಮೇಶ್ 200 ಉದ್ರಿ ತಗೊಂಡ', 'ಉದ್ರಿ'], ['ml', 'രമേഷ് 200 കടം വാങ്ങി', 'കടം'], ['gu', 'રમેશે 200 ઉધાર લીધા', 'ઉધાર'], ['pa', 'ਰਮੇਸ਼ ਨੇ 200 ਉਧਾਰ ਲਏ', 'ਉਧਾਰ']]) {
    const res = await engine.handle(text, lang);
    assert.strictEqual(res.status, 'done', `${lang}: ${res.reply}`);
    assert.ok(res.reply.includes(word), `${lang}: ${res.reply}`);
  }
});
