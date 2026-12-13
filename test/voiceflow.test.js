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
