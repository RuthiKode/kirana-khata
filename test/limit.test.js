const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'khata-limit-'));
delete process.env.ANTHROPIC_API_KEY;

const { parse } = require('../src/parser');
const engine = require('../src/engine');
const store = require('../src/store');

test('limit phrases are understood, and a name like Seema is not', () => {
  assert.strictEqual(parse('Ramesh ki limit 5000 karo').intent, 'limit');
  assert.strictEqual(parse('రమేష్ లిమిట్ 5000').intent, 'limit');
  assert.strictEqual(parse('Set Ramesh limit to 3000').intent, 'limit');
  assert.strictEqual(parse('Seema ne 200 udhaar liye').intent, 'credit');
});

test('credit past the limit asks first; yes saves, no cancels', async () => {
  store.reset();
  // Ramesh owes 450; no limit until the shopkeeper sets one.
  store.setLimit('c1', 2000);
  const ask = await engine.handle('Ramesh ne 1800 udhaar liye', 'hi');
  assert.strictEqual(ask.status, 'pending');
  assert.strictEqual(ask.pending.reason, 'limit');
  assert.match(ask.reply, /सीमा/);
  const no = await engine.handle('nahi', 'hi', ask.pending);
  assert.strictEqual(no.status, 'done');
  assert.strictEqual(store.balanceOf('c1'), 450);
  const yes = await engine.handle('haan', 'hi', ask.pending);
  assert.strictEqual(yes.status, 'done');
  assert.strictEqual(store.balanceOf('c1'), 2250);
});

test('within the limit there is no question', async () => {
  store.reset();
  const res = await engine.handle('Ramesh ne 200 udhaar liye', 'hi');
  assert.strictEqual(res.status, 'done');
});

test('payments are never blocked by the limit', async () => {
  store.reset();
  const res = await engine.handle('Ramesh ne 100 diye', 'hi');
  assert.strictEqual(res.status, 'done');
});

test('setting a limit by voice raises it', async () => {
  store.reset();
  const set = await engine.handle('Ramesh ki limit 5000 karo', 'hi');
  assert.strictEqual(set.status, 'done');
  assert.strictEqual(store.limitOf(store.getCustomer('c1')), 5000);
  const res = await engine.handle('Ramesh ne 1800 udhaar liye', 'hi');
  assert.strictEqual(res.status, 'done');
});

test('Telugu over-limit question is in Telugu', async () => {
  store.reset();
  store.setLimit('c1', 2000);
  const ask = await engine.handle('రమేష్ 1800 అప్పు తీసుకున్నాడు', 'te');
  assert.strictEqual(ask.pending.reason, 'limit');
  assert.match(ask.reply, /పరిమితి/);
});

test('a big amount within the customer\'s own limit asks only once', async () => {
  store.reset();
  store.setLimit('c3', 20000);
  const ask = await engine.handle('Abdul ne 15000 udhaar liye', 'hi');
  assert.strictEqual(ask.pending.reason, 'large');
  const yes = await engine.handle('haan', 'hi', ask.pending);
  assert.strictEqual(yes.status, 'done');
});

test('limits survive a browser restore', () => {
  store.inSpace('limitrestore1234', () => {
    const b = store.backup();
    b.customers[0].limit = 7000;
    b.creditLimit = 3000;
    b.transactions.push({ id: 'x1', customerId: 'c1', type: 'credit', amount: 10, ts: Date.now() });
    assert.strictEqual(store.restore(b), true);
    assert.strictEqual(store.limitOf(store.getCustomer('c1')), 7000);
    // A shop-wide limit from an older backup is not brought back.
    assert.strictEqual(store.limitOf(store.getCustomer('c2')), Infinity);
  });
});

test('no limit is set until the shopkeeper sets one', async () => {
  store.reset();
  const res = await engine.handle('Ramesh ne 5000 udhaar liye', 'hi');
  assert.strictEqual(res.status, 'done');
  assert.strictEqual(store.snapshot().customers.find((c) => c.id === 'c1').limit, null);
});
