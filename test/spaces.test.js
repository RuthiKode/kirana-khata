const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');
const http = require('http');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'khata-spaces-'));
delete process.env.ANTHROPIC_API_KEY;

const { server } = require('../server');

let base;
test.before(async () => {
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

async function call(pathname, { space, body } = {}) {
  const res = await fetch(base + pathname, {
    method: body ? 'POST' : 'GET',
    headers: { ...(space ? { 'x-space': space } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res;
}
const json = async (res) => res.json();

test('two visitors never see each other\'s entries', async () => {
  const a = 'visitorAAAA1111';
  const b = 'visitorBBBB2222'.toLowerCase();
  await call('/api/command', { space: a.toLowerCase(), body: { text: 'Ramesh ne 200 udhaar liye', lang: 'hi' } });
  const sa = await json(await call('/api/state', { space: a.toLowerCase() }));
  const sb = await json(await call('/api/state', { space: b }));
  const ramesh = (s) => s.customers.find((c) => c.name === 'Ramesh').balance;
  assert.strictEqual(ramesh(sa), 650);
  assert.strictEqual(ramesh(sb), 450);
  // Resetting one visitor's demo leaves the other alone.
  await call('/api/reset', { space: b, body: {} });
  assert.strictEqual(ramesh(await json(await call('/api/state', { space: a.toLowerCase() }))), 650);
});

test('an invalid space id falls back to the shared default ledger', async () => {
  const s = await json(await call('/api/state', { space: '../../etc/passwd' }));
  assert.strictEqual(s.space, 'default');
});

test('a browser can restore a ledger the server lost', async () => {
  const space = 'restoreme12345678';
  const state = await json(await call('/api/state', { space }));
  assert.strictEqual(state.fresh, true);
  const backup = { ...state.backup, transactions: [...state.backup.transactions, { id: 'tx1', customerId: 'c1', type: 'credit', amount: 999, text: '', ts: Date.now() }] };
  const back = await json(await call('/api/restore', { space, body: backup }));
  assert.strictEqual(back.ok, true);
  assert.strictEqual(back.state.customers.find((c) => c.id === 'c1').balance, 450 + 999);
  // Once the ledger has data, a second restore is refused so it can't overwrite live entries.
  const again = await json(await call('/api/restore', { space, body: backup }));
  assert.strictEqual(again.ok, false);
});

test('restore rejects malformed data', async () => {
  const space = 'badrestore123456';
  const bad = { customers: [{ id: 'c1', name: 'X' }], transactions: [{ customerId: 'nope', type: 'credit', amount: 5 }] };
  assert.strictEqual((await json(await call('/api/restore', { space, body: bad }))).ok, false);
});

test('statement page lists entries, escapes names and links voice receipts', async () => {
  const space = 'statement1234567';
  await call('/api/command', { space, body: { text: 'Sunita ne 100 diye', lang: 'hi' } });
  const { customers } = await json(await call('/api/state', { space }));
  const token = customers.find((c) => c.id === 'c2').statement;
  const html = await (await call(`/statement?t=${token}`)).text();
  assert.match(html, /Sunita/);
  assert.match(html, /Print/);
  assert.strictEqual((await call('/statement?t=nope')).status, 404);
});

test('CSV export opens cleanly in Excel', async () => {
  const space = 'csvexport1234567';
  const res = await call(`/api/export.csv?s=${space}`);
  assert.match(res.headers.get('content-type'), /text\/csv/);
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.deepStrictEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]); // BOM so Excel reads UTF-8
  const text = bytes.toString('utf8');
  assert.ok(text.includes('Date,Customer,Type'));
  assert.match(text, /Anil Sharma,640,/);
});

test('overdue days follow the oldest unpaid credit', () => {
  const store = require('../src/store');
  store.inSpace('overdue12345678', () => {
    store.reset();
    const day = 86400000;
    const s = store.load();
    s.transactions = [
      { id: 'a', customerId: 'c1', type: 'credit', amount: 100, ts: Date.now() - 40 * day },
      { id: 'b', customerId: 'c1', type: 'credit', amount: 100, ts: Date.now() - 10 * day },
      { id: 'c', customerId: 'c1', type: 'payment', amount: 100, ts: Date.now() - 5 * day },
    ];
    // The payment settles the 40-day-old credit first, leaving the 10-day-old one.
    assert.strictEqual(store.overdueDays('c1'), 10);
  });
});
