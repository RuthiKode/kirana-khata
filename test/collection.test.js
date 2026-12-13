const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'khata-collect-'));
process.env.WHATSAPP_TOKEN = 't';
process.env.WHATSAPP_PHONE_NUMBER_ID = '1';
process.env.WHATSAPP_BILL_TEMPLATE = 'khata_bill';
process.env.WHATSAPP_OWNER_SPACE = 'ownershop12345';
const store = require('../src/store');
const engine = require('../src/engine');
const { server } = require('../server');

const sent = [];
const realFetch = global.fetch;
global.fetch = async (url, opts) => {
  if (!String(url).startsWith('https://graph.facebook.com/')) return realFetch(url, opts);
  sent.push(JSON.parse(opts.body));
  return new Response('{}', { status: 200 });
};
let base;
test.before(async () => { await new Promise((r) => server.listen(0, r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => { server.close(); global.fetch = realFetch; });

const ist = (text) => Date.parse(`${text}+05:30`);
const say = async (space, text, pending = null, lang = 'en') => (await realFetch(`${base}/api/command`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-space': space }, body: JSON.stringify({ text, lang, pending }) })).json();
const phones = () => { store.setPhone('c1', '9876543210'); store.setPhone('c2', '9876501234'); };

test('credit is due on the first 10th after it was given', () => {
  assert.strictEqual(store.dueFor(ist('2026-12-09T18:00:00'), 10), ist('2026-12-10T23:59:59'));
  assert.strictEqual(store.dueFor(ist('2026-12-10T09:00:00'), 10), ist('2027-01-10T23:59:59'));
});

test('a payment before the due date is marked part payment and lowers the balance', () => {
  store.inSpace('partpay1234567', () => {
    store.reset();
    store.addTransaction('c1', 'payment', 100, '');
    const st = store.statementFor('c1');
    assert.strictEqual(st.balance, 350);
    assert.strictEqual(st.entries.at(-1).partial, true);
    assert.ok(st.due > Date.now());
  });
});

test('"send the bills" asks first; "send bill" still bills one customer', async () => {
  const space = 'billsshop12345';
  store.inSpace(space, () => { store.reset(); phones(); store.save(); });
  for (const text of ['send the bills', 'sabko bill bhejo', 'सबको बिल भेजो', 'send all bills']) {
    const r = await say(space, text);
    assert.strictEqual(r.status, 'pending', text);
    assert.strictEqual(r.pending.type, 'bills', text);
    assert.match(r.reply, /2/, text);
  }
  const ask = await say(space, 'send the bills');
  const yes = await say(space, 'yes', ask.pending);
  assert.strictEqual(yes.bills.length, 2);
  assert.match(yes.bills[0].message, /Due date/);
  assert.match(yes.bills[0].whatsapp, /^https:\/\/wa\.me\/91/);
  assert.strictEqual(sent.length, 0, 'only the owner ledger sends by itself');
  const one = await say(space, 'send Ramesh his bill');
  assert.ok(one.reminder && !one.bills);
});

test('the owner ledger sends every bill through WhatsApp after one yes', async () => {
  const space = 'ownershop12345';
  store.inSpace(space, () => { store.reset(); phones(); store.save(); });
  const ask = await say(space, 'send the bills');
  assert.strictEqual(sent.length, 0);
  const yes = await say(space, 'yes', ask.pending);
  assert.strictEqual(sent.length, 2);
  assert.strictEqual(sent[0].type, 'template');
  assert.match(yes.reply, /Bills sent: 2/);
});

test('the Pay Now link opens without the ledger, with the amount filled in', async () => {
  const space = 'paynowshop1234';
  store.inSpace(space, () => { store.reset(); phones(); store.setPay({ vpa: 'shop@okaxis' }); });
  const r = await say(space, 'send Ramesh his bill');
  const url = /Pay Now: (\S+)/.exec(r.reminder.message)[1];
  store.inSpace(space, () => store.reset());
  const page = await (await realFetch(url)).text();
  assert.match(page, /upi:\/\/pay\?pa=shop@okaxis&amp;pn=[^"]+&amp;am=450\.00/);
});

test('"send bill" sends it without a tap for the owner ledger', async () => {
  const space = 'ownershop12345';
  store.inSpace(space, () => { store.reset(); phones(); store.save(); });
  sent.length = 0;
  const r = await say(space, 'send Ramesh his bill');
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0].to, '919876543210');
  assert.match(r.reply, /Bills sent: 1/);
  assert.strictEqual(r.reminder, undefined);
});
