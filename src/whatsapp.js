// WhatsApp entries: a shopkeeper messages the shop's WhatsApp number
// ("Ramesh ne 200 udhaar liye") and gets the same reply the app would speak.
// Uses Meta's WhatsApp Cloud API webhook. Setup: docs/whatsapp-setup.md.
//
// Each sender's phone number has its own private ledger (a space named by a
// hash of the number), its own language ("lang te") and its own pending
// question, so "haan" in the next message answers a read-back.
//
// Environment:
//   WHATSAPP_VERIFY_TOKEN     any string you choose; Meta sends it back once to verify
//   WHATSAPP_TOKEN            access token for sending messages and fetching voice notes
//   WHATSAPP_PHONE_NUMBER_ID  the sending number's id from the Meta app
//   WHATSAPP_APP_SECRET       optional; when set, every webhook must be signed with it
//   WHATSAPP_API_VERSION      optional Graph API version, default v21.0

const crypto = require('crypto');
const store = require('./store');
const engine = require('./engine');
const asr = require('./asr');
const links = require('./links');
const { CODES, pack } = require('./langs');

const graph = (path) => `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION || 'v21.0'}/${path}`;

// A stable private ledger per phone number: 'wa' + 26 hex characters.
function spaceFor(phone) {
  return `wa${crypto.createHash('sha256').update(String(phone)).digest('hex').slice(0, 26)}`;
}

// GET /api/whatsapp: Meta's one-time verification handshake.
function verify(query) {
  const ok = query.get('hub.mode') === 'subscribe'
    && process.env.WHATSAPP_VERIFY_TOKEN
    && query.get('hub.verify_token') === process.env.WHATSAPP_VERIFY_TOKEN;
  return ok ? { status: 200, body: query.get('hub.challenge') || '' } : { status: 403, body: 'Verification failed' };
}

// X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(app secret, raw body).
function signatureOk(rawBody, header) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) return true;
  if (!header || !header.startsWith('sha256=')) return false;
  const expected = Buffer.from(crypto.createHmac('sha256', secret).update(rawBody).digest('hex'));
  const given = Buffer.from(header.slice(7));
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

async function sendText(to, body) {
  if (!process.env.WHATSAPP_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID) return false;
  const res = await fetch(graph(`${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`), {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: body.slice(0, 4000) } }),
    signal: AbortSignal.timeout(10000),
  });
  return res.ok;
}

// Sending from the shop's number is switched on for one ledger only, because a
// public site must not let any visitor message people. Two ways to send:
//   WHATSAPP_BILL_TEMPLATE  an approved template ({{1}} name, {{2}} amount,
//                           {{3}} due date, {{4}} link); reaches anyone.
//   WHATSAPP_FREEFORM=1     the full bill as text. Meta delivers it only to
//                           people who messaged the number in the last 24 hours.
function canSendBills(space) {
  const e = process.env;
  return Boolean(e.WHATSAPP_TOKEN && e.WHATSAPP_PHONE_NUMBER_ID && (e.WHATSAPP_BILL_TEMPLATE || e.WHATSAPP_FREEFORM === '1')
    && e.WHATSAPP_OWNER_SPACE && e.WHATSAPP_OWNER_SPACE === space);
}

async function sendBill(bill, link) {
  const name = process.env.WHATSAPP_BILL_TEMPLATE;
  const content = name
    ? { type: 'template', template: {
      name,
      language: { code: process.env.WHATSAPP_BILL_TEMPLATE_LANG || 'en' },
      components: [{ type: 'body', parameters: [bill.name, `₹${bill.amount}`, bill.due || '-', link].map((text) => ({ type: 'text', text: String(text) })) }],
    } }
    : { type: 'text', text: { body: `${bill.message}\n🔗 ${link}`.slice(0, 4000) } };
  const res = await fetch(graph(`${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`), {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: bill.phone, ...content }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) console.warn('WhatsApp send failed:', res.status, (await res.text().catch(() => '')).slice(0, 200));
  return res.ok;
}

async function downloadMedia(id) {
  const auth = { authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` };
  const meta = await (await fetch(graph(id), { headers: auth, signal: AbortSignal.timeout(10000) })).json();
  if (!meta.url) throw new Error('No media URL');
  const file = await fetch(meta.url, { headers: auth, signal: AbortSignal.timeout(15000) });
  return { buffer: Buffer.from(await file.arrayBuffer()), mime: meta.mime_type || 'audio/ogg' };
}

const ui = (lang, key) => pack(lang).ui[key] || pack('en').ui[key];

function helpText(lang) {
  const examples = (pack(lang).examples || pack('en').examples).slice(0, 4).map((e) => `• ${e}`).join('\n');
  return [
    '📒 Kirana Khata',
    `${ui(lang, 'trySaying')}:`,
    examples,
    '',
    'ledger: who owes the most',
    `lang ${CODES.join('/')}: change language`,
  ].join('\n');
}

// Runs one message through the same engine as the app, inside the sender's ledger.
async function handleMessage(msg, baseUrl) {
  const from = msg.from;
  return store.inSpace(spaceFor(from), async () => {
    const lang = store.meta('lang') || 'en';
    let text = '';

    if (msg.type === 'text') text = String(msg.text?.body || '').trim();
    else if (msg.type === 'audio') {
      if (!asr.enabled()) {
        const local = ui(lang, 'typeInstead');
        return { to: from, reply: `Voice notes need a speech service, which is not switched on yet. Please type the entry, or use the app.${lang !== 'en' ? `\n${local}` : ''}` };
      }
      try {
        const media = await downloadMedia(msg.audio.id);
        const names = store.customers().flatMap((c) => [c.name, ...(c.aliases || [])]);
        text = (await asr.transcribe(media.buffer, media.mime, lang, names)).text;
      } catch {
        return { to: from, reply: 'Could not hear that voice note. Please send it again, or type it.' };
      }
    } else {
      return { to: from, reply: helpText(lang) };
    }

    if (!text) return { to: from, reply: helpText(lang) };
    const lower = text.toLowerCase();
    const langCmd = /^lang(?:uage)?\s+([a-z]{2})$/.exec(lower);
    if (langCmd && CODES.includes(langCmd[1])) {
      store.meta('lang', langCmd[1]);
      return { to: from, reply: `${pack(langCmd[1]).meta.name} ✓\n${ui(langCmd[1], 'trySaying')}: ${pack(langCmd[1]).examples[0]}` };
    }
    if (lower === 'help' || lower === 'hi' || lower === 'hello') return { to: from, reply: helpText(lang) };
    if (lower === 'ledger' || lower === 'khata') text = 'who owes the most';

    const pending = store.meta('pending') || null;
    const res = await engine.handle(text, lang, pending);
    store.meta('pending', res.status === 'pending' ? res.pending : null);
    if (res.transactionId) store.tagSource(res.transactionId, 'whatsapp');

    let reply = res.reply;
    if (res.status === 'pending' && res.pending?.type === 'choose') {
      const names = res.pending.options.map((id) => store.getCustomer(id)?.name).filter(Boolean);
      reply += `\n${names.map((n, i) => `${i + 1}. ${n}`).join('\n')}`;
    }
    if (res.transactionId && res.customerId) reply += `\n📄 ${baseUrl}/statement?t=${links.seal(spaceFor(from), res.customerId)}`;
    if (res.reminder) reply += `\n\n${ui(lang, 'notify')}:\n${res.reminder.message}`;
    return { to: from, reply, result: res };
  });
}

// POST /api/whatsapp: one webhook call can carry several messages.
async function receive(rawBody, signature, baseUrl) {
  if (!signatureOk(rawBody, signature)) return { status: 401, handled: [] };
  let body;
  try { body = JSON.parse(rawBody); } catch { return { status: 400, handled: [] }; }
  const messages = (body.entry || []).flatMap((e) => (e.changes || []).flatMap((c) => c.value?.messages || []));
  const handled = [];
  for (const msg of messages) {
    const out = await handleMessage(msg, baseUrl);
    out.sent = await sendText(out.to, out.reply).catch(() => false);
    handled.push(out);
  }
  // Meta only needs a 200; status-only callbacks (delivered/read) carry no messages.
  return { status: 200, handled };
}

module.exports = { canSendBills, sendBill, verify, receive, spaceFor, signatureOk, handleMessage };
