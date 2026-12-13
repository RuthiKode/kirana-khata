// Sentences a mentor might try off-script. Each one once saved something wrong
// or gave a useless reply.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'khata-offscript-'));
delete process.env.ANTHROPIC_API_KEY;
const { handle } = require('../src/engine');
const store = require('../src/store');
const say = (text) => handle(text, 'en');

test.beforeEach(() => store.reset());

test('an order not to write never writes', async () => {
  const before = store.load().transactions.length;
  for (const text of ['Ramesh ko 200 mat likho', "don't add 200 to Ramesh", 'Ramesh ko 200 मत लिखो']) {
    const res = await say(text);
    assert.equal(res.intent, 'refused', text);
    assert.equal(res.pending, undefined, text);
  }
  assert.equal(store.load().transactions.length, before);
});

test('money handed to a customer is udhaar and is read back', async () => {
  for (const text of ['Ramesh ko 200 diye', 'I gave Ramesh 200']) {
    store.reset();
    const res = await say(text);
    assert.equal(res.pending?.action.kind, 'credit', text);
    assert.equal(res.transactionId, undefined, text);
  }
  store.reset();
  assert.equal((await say('Ramesh ne 200 wapas kiye')).pending.action.kind, 'payment');
});

test('shop questions, bills, help and bare names are understood', async () => {
  const cases = { 'aaj kitna udhaar diya': 'summary', 'total baaki kitna hai': 'summary', help: 'help',
    'send Ramesh his bill': 'remind', 'Ramesh ko bill bhejo': 'remind', Ramesh: 'balance',
    'Ramesh ki entry delete karo': 'edit', 'change Ramesh last entry to 250': 'edit' };
  for (const [text, intent] of Object.entries(cases)) assert.equal((await say(text)).intent, intent, text);
  for (const text of ['aaj 500 ka maal aaya', 'bijli ka bill 800 bhara', 'Ramesh ki umar 45 hai']) {
    assert.equal((await say(text)).pending, undefined, text);
  }
});

test('manual change and cancel keep the history and survive restore and undo', () => {
  const tx = store.addTransaction('c1', 'credit', 100, 'x');
  const before = store.balanceOf('c1') - 100;
  const changed = store.amend(tx.id, { amount: 150, type: 'credit' });
  assert.equal(store.balanceOf('c1'), before + 150);
  assert.equal(store.amend(tx.id, { amount: 1, type: 'credit' }), null, 'a replaced entry cannot change again');
  assert.equal(store.amend(changed.id, { amount: -5, type: 'credit' }), null);
  assert.ok(store.amend(changed.id, { cancel: true }));
  assert.equal(store.balanceOf('c1'), before);
  const copy = store.backup();
  assert.ok(store.restore(copy));
  assert.equal(store.balanceOf('c1'), before, 'cancelled stays cancelled');
  store.undoLast();
  assert.equal(store.balanceOf('c1'), before + 150, 'undo brings it back');
});

test('several entries in one sentence are read back and saved together', async () => {
  const before = store.load().transactions.length;
  const res = await say('Ramesh 100 udhaar, Sunita 200 udhaar aur Lakshmi ne 50 diye');
  assert.equal(res.pending?.type, 'batch');
  assert.deepEqual(res.pending.items.map((i) => [i.kind, i.amount]), [['credit', 100], ['credit', 200], ['payment', 50]]);
  assert.equal(store.load().transactions.length, before, 'nothing saved before yes');
  const done = await handle('haan', 'en', res.pending);
  assert.equal(store.load().transactions.length, before + 3, done.reply);
});

test('one unclear part rejects the whole batch', async () => {
  const before = store.load().transactions.length;
  for (const text of ['Ramesh 100 aur Nobody 200', 'Ramesh 100 aur 200', 'Ramesh 100, Anil 200',
    'Ramesh 100 udhaar aur Sunita ne 200 nahi diye', 'Ramesh 100 aur Sunita 200 mat likho']) {
    const res = await say(text);
    assert.equal(res.pending, undefined, text);
  }
  assert.equal(store.load().transactions.length, before);
});

test('everyday words are not mistaken for edit or send commands', async () => {
  for (const text of ['Ramesh ke naam 200 ki entry kar do', 'Ramesh ko 50 change diya']) {
    store.reset();
    const res = await say(text);
    assert.notEqual(res.intent, 'edit', text);
    assert.equal(res.amount > 0, true, text);
  }
  assert.equal((await say('Ramesh ka bill kitna hai?')).intent, 'balance');
});

test('punctuation and rupee signs from dictation still batch', async () => {
  const res = await say('Okay, Ramesh ₹100 udhaar, Sunita Rs. 200 udhaar.');
  assert.deepEqual(res.pending?.items?.map((i) => i.amount), [100, 200], res.reply);
});

test('WhatsApp links carry the Indian country code', async () => {
  store.setPhone('c1', '9876543210');
  const res = await say('Ramesh ko bill bhejo');
  assert.match(res.reminder.whatsapp, /wa\.me\/919876543210\?/);
  assert.equal(res.reminder.phone, '919876543210');
});

test('yes and no work in any language, whatever the screen language', () => {
  const { yesNo } = require('../src/parser');
  for (const w of ['yes', 'yah', 'yep', 'haan', 'ha', 'OK', 'यस', 'ओके', 'ఓకే', 'అవును', 'ஆமா', 'ಹೌದು', 'അതെ', 'হ্যাঁ', 'હા', 'ਹਾਂ']) assert.equal(yesNo(w), 'yes', w);
  for (const w of ['no', 'na', 'naa', 'nah', 'nope', 'nahi', 'नो', 'नहीं', 'వద్దు', 'வேண்டாம்', 'ಬೇಡ', 'വേണ്ട', 'না', 'ના', 'ਨਹੀਂ']) assert.equal(yesNo(w), 'no', w);
});

test('"send bill" means the customer just talked about; UK English works like English', async () => {
  await handle('Sunita ne 50 diye', 'en-gb', null, { commandId: 'uk-1' });
  const res = await say('send bill');
  assert.equal(res.intent, 'remind', res.reply);
  assert.match(res.reminder.message, /Sunita/);
});
