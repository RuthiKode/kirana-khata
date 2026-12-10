// WhatsApp webhook: verification, entries by text, answering a read-back,
// signatures, and voice notes when no speech service is set up.
// Meta's Graph API is stubbed: nothing leaves the machine.

const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'khata-wa-'));
delete process.env.ANTHROPIC_API_KEY;
delete process.env.WISPR_API_URL;
delete process.env.WISPR_API_KEY;
process.env.WHATSAPP_VERIFY_TOKEN = 'test-verify';
process.env.WHATSAPP_TOKEN = 'test-token';
process.env.WHATSAPP_PHONE_NUMBER_ID = '12345';

const { server } = require('../server');
const store = require('../src/store');
const { spaceFor } = require('../src/whatsapp');

// Record what would be sent to WhatsApp; pass everything else through.
const sent = [];
const realFetch = global.fetch;
global.fetch = async (url, opts) => {
  if (String(url).startsWith('https://graph.facebook.com')) {
    sent.push({ url: String(url), body: JSON.parse(opts.body) });
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.test' }] }), { status: 200 });
  }
  return realFetch(url, opts);
};

let base;
test.before(async () => {
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); global.fetch = realFetch; delete process.env.WHATSAPP_APP_SECRET; });

const PHONE = '919800000001';
function webhook(messages) {
  return { object: 'whatsapp_business_account', entry: [{ changes: [{ value: { metadata: { phone_number_id: '12345' }, messages } }] }] };
}
async function post(payload, headers = {}) {
  const body = JSON.stringify(payload);
  const res = await realFetch(`${base}/api/whatsapp`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body });
  return { status: res.status, json: await res.json().catch(() => null), body };
}
const text = (body, from = PHONE) => ({ from, id: `m${Math.random()}`, type: 'text', text: { body } });
const lastReply = () => sent[sent.length - 1].body.text.body;

test('Meta verification handshake echoes the challenge only with the right token', async () => {
  const ok = await realFetch(`${base}/api/whatsapp?hub.mode=subscribe&hub.verify_token=test-verify&hub.challenge=4242`);
  assert.strictEqual(ok.status, 200);
  assert.strictEqual(await ok.text(), '4242');
  const bad = await realFetch(`${base}/api/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=4242`);
  assert.strictEqual(bad.status, 403);
});

test('a text message logs an entry in the sender\'s own ledger and replies on WhatsApp', async () => {
  sent.length = 0;
  const res = await post(webhook([text('Ramesh ne 200 udhaar liye')]));
  assert.strictEqual(res.status, 200);
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0].body.to, PHONE);
  assert.match(sent[0].url, /\/12345\/messages$/);
  assert.match(lastReply(), /Ramesh, ₹200 added on credit/);
  assert.match(lastReply(), /\/statement\?c=c1&s=wa/);
  store.inSpace(spaceFor(PHONE), () => {
    assert.strictEqual(store.balanceOf('c1'), 650);
    assert.strictEqual(store.load().transactions.at(-1).source, 'whatsapp');
  });
  // Another number has its own ledger.
  store.inSpace(spaceFor('919800000002'), () => assert.strictEqual(store.balanceOf('c1'), 450));
});

test('"haan" in the next message answers a read-back', async () => {
  sent.length = 0;
  await post(webhook([text('ramesh 100')]));
  assert.match(lastReply(), /Add it\? Yes or no/);
  await post(webhook([text('haan')]));
  assert.match(lastReply(), /added on credit/);
  store.inSpace(spaceFor(PHONE), () => assert.strictEqual(store.balanceOf('c1'), 750));
});

test('"lang te" switches the sender\'s replies to Telugu', async () => {
  sent.length = 0;
  await post(webhook([text('lang te')]));
  await post(webhook([text('సునీత 100 ఇచ్చింది')]));
  assert.match(lastReply(), /వచ్చింది/);
  await post(webhook([text('lang en')]));
});

test('a voice note without a speech service gets a clear text fallback', async () => {
  sent.length = 0;
  await post(webhook([{ from: PHONE, id: 'a1', type: 'audio', audio: { id: 'media1', mime_type: 'audio/ogg; codecs=opus' } }]));
  assert.match(lastReply(), /Voice notes need a speech service/);
});

test('with an app secret set, unsigned or wrongly signed webhooks are rejected', async () => {
  process.env.WHATSAPP_APP_SECRET = 'shh';
  sent.length = 0;
  const payload = webhook([text('Sunita ne 50 diye')]);
  assert.strictEqual((await post(payload)).status, 401);
  assert.strictEqual((await post(payload, { 'x-hub-signature-256': 'sha256=deadbeef' })).status, 401);
  const body = JSON.stringify(payload);
  const sig = `sha256=${crypto.createHmac('sha256', 'shh').update(body).digest('hex')}`;
  const res = await realFetch(`${base}/api/whatsapp`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': sig }, body });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(sent.length, 1);
  delete process.env.WHATSAPP_APP_SECRET;
});

test('status callbacks with no messages are acknowledged and ignored', async () => {
  sent.length = 0;
  const res = await post({ entry: [{ changes: [{ value: { statuses: [{ status: 'delivered' }] } }] }] });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(sent.length, 0);
});

test('the app records where an entry came from, and the CSV shows it', async () => {
  const space = 'sourcetest12345';
  const res = await realFetch(`${base}/api/command`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-space': space }, body: JSON.stringify({ text: 'Sunita paid 100', lang: 'en', source: 'wispr-flow' }) });
  const j = await res.json();
  assert.strictEqual(j.state.transactions[0].source, 'wispr-flow');
  const csv = await (await realFetch(`${base}/api/export.csv?s=${space}`)).text();
  assert.match(csv, /Entered by/);
  assert.match(csv, /Wispr Flow/);
});
