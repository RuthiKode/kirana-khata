const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'khata-flow-'));
const store = require('../src/store');
const engine = require('../src/engine');

const say = (text, pending = null, lang = 'en') => engine.handle(text, lang, pending);

test('"open ...\'s account" shows that customer', async () => {
  store.reset();
  for (const text of ["Open Ramesh's account", 'open the account of Ramesh', 'Ramesh ka khata kholo', 'रमेश का खाता खोलो']) {
    const r = await say(text);
    assert.strictEqual(r.open, true, text);
    assert.strictEqual(r.customerId, 'c1', text);
  }
  const which = await say('open Anil account');
  assert.strictEqual(which.status, 'pending');
  assert.strictEqual((await say('Sharma', which.pending)).open, true);
  assert.notStrictEqual((await say('open Zoya account')).open, true);
});

test('"add" asks for the number, reads it back, then saves both', async () => {
  store.reset();
  const ask = await say('Add Ruthik');
  assert.strictEqual(ask.pending.type, 'newPhone');
  assert.match(ask.reply, /mobile number/i);
  const before = store.customers().length;
  const back = await say('nine eight seven six five, double four 3 2 1', ask.pending);
  assert.match(back.reply, /9876544321/);
  assert.strictEqual(store.customers().length, before, 'nothing saved before yes');
  const done = await say('yes', back.pending);
  assert.strictEqual(store.getCustomer(done.customerId).name, 'Ruthik');
  assert.strictEqual(store.getCustomer(done.customerId).phone, '9876544321');
});

test('a short number is asked again; skip saves without one; cancel saves nothing', async () => {
  store.reset();
  const ask = await say('Add Ruthik');
  const again = await say('98765', ask.pending);
  assert.strictEqual(again.status, 'pending');
  const done = await say('skip', again.pending);
  assert.strictEqual(store.getCustomer(done.customerId).name, 'Ruthik');
  store.reset();
  const before = store.customers().length;
  await say('cancel', (await say('Add Ruthik')).pending);
  assert.strictEqual(store.customers().length, before);
});

test('"delete ..." asks first, then removes the customer and every entry', async () => {
  store.reset();
  const ask = await say('Delete Ramesh');
  assert.match(ask.reply, /₹450/);
  assert.ok(store.getCustomer('c1'), 'nothing removed before yes');
  await say('no', ask.pending);
  assert.ok(store.getCustomer('c1'));
  for (const text of ["delete Ramesh's account", 'Ramesh ko delete karo']) assert.strictEqual((await say(text)).pending.action.kind, 'delete', text);
  const done = await say('yes', (await say('remove customer Ramesh')).pending);
  assert.match(done.reply, /deleted/);
  assert.ok(!store.getCustomer('c1'));
  assert.strictEqual(store.load().transactions.some((t) => t.customerId === 'c1'), false);
});

test('English corrections change the last entry after a yes', async () => {
  store.reset();
  for (const [fix, want] of [['No, 800 not 900.', 800], ['make it 700', 700]]) {
    const done = await say('Sunita took 900 rupees on credit');
    store.load().context = { customerId: done.customerId, transactionId: done.transactionId, at: Date.now() };
    const ask = await engine.handle(fix, 'en', null);
    assert.strictEqual(ask.status, 'pending', fix);
    await say('yes', ask.pending);
    assert.strictEqual(store.activeEntries().at(-1).amount, want, fix);
  }
});

test('a number spoken one word at a time is understood', async () => {
  store.reset();
  const back = await say('nine eight seven six five four three two one zero', (await say('Add Suresh')).pending);
  assert.match(back.reply, /9876543210/);
});
