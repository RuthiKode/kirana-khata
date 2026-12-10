// The backend voice pipeline: Wispr Flow on the server (stubbed here), falling
// back to the browser's text, and the speech cleanup every sentence goes through.

const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'khata-voice-'));
delete process.env.ANTHROPIC_API_KEY;
process.env.WISPR_API_URL = 'https://wispr.test/api';
process.env.WISPR_API_KEY = 'test-key';

const { server } = require('../server');
const { parse } = require('../src/parser');

// Stand-in for Wispr's API: records each request, answers with the next queued reply.
const wisprCalls = [];
const wisprReplies = [];
const realFetch = global.fetch;
global.fetch = async (url, opts) => {
  if (String(url) === process.env.WISPR_API_URL) {
    wisprCalls.push({ headers: opts.headers, body: JSON.parse(opts.body) });
    const next = wisprReplies.shift() || { status: 200, json: { text: '' } };
    return new Response(JSON.stringify(next.json), { status: next.status });
  }
  return realFetch(url, opts);
};

let base;
test.before(async () => {
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); global.fetch = realFetch; });

// A small but real 16 kHz WAV of silence, as the browser sends it.
function wavDataUrl(seconds = 1) {
  const n = 16000 * seconds;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24);
  b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  return `data:audio/wav;base64,${b.toString('base64')}`;
}

async function command(body, space) {
  const res = await realFetch(`${base}/api/command`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-space': space }, body: JSON.stringify(body) });
  return res.json();
}

test('the app is told the server has Wispr Flow', async () => {
  const s = await (await realFetch(`${base}/api/state`, { headers: { 'x-space': 'voicestate1234' } })).json();
  assert.strictEqual(s.voice.server, 'wispr-flow');
});

test('Wispr\'s text leads; the browser\'s garbled guess becomes a backup', async () => {
  wisprCalls.length = 0;
  wisprReplies.push({ status: 200, json: { text: 'Ramesh ne 300 udhaar liye.', detected_language: 'hi' } });
  const r = await command({ text: 'remesh ne tin so udhar', lang: 'hi', wav: wavDataUrl() }, 'voicewispr12345');
  assert.strictEqual(r.heardBy, 'wispr-flow');
  assert.strictEqual(r.heard, 'Ramesh ne 300 udhaar liye.');
  assert.strictEqual(r.amount, 300);
  assert.strictEqual(r.customerId, 'c1');
  // What we sent Wispr: the audio, the shop's language plus English, and the customer names.
  const sent = wisprCalls[0];
  assert.strictEqual(sent.headers.authorization, 'Bearer test-key');
  assert.deepStrictEqual(sent.body.language, ['hi', 'en']);
  assert.ok(sent.body.context.dictionary_context.includes('Ramesh'));
  assert.ok(sent.body.context.dictionary_context.includes('रमेश'));
  assert.ok(Buffer.from(sent.body.audio, 'base64').subarray(0, 4).toString() === 'RIFF');
});

test('if Wispr fails, the browser\'s text is used and nothing breaks', async () => {
  wisprReplies.push({ status: 500, json: { error: 'down' } });
  const r = await command({ text: 'Sunita ne 100 diye', lang: 'hi', wav: wavDataUrl() }, 'voicefail123456');
  assert.strictEqual(r.heardBy, 'browser');
  assert.strictEqual(r.amount, 100);
  assert.strictEqual(r.status, 'done');
});

test('Wispr can hear a sentence the browser missed entirely', async () => {
  wisprReplies.push({ status: 200, json: { text: 'Lakshmi ne 500 diye' } });
  const r = await command({ text: '', lang: 'hi', wav: wavDataUrl() }, 'voicemissed1234');
  assert.strictEqual(r.heardBy, 'wispr-flow');
  assert.strictEqual(r.customerId, 'c4');
});

test('without audio, Wispr is not called', async () => {
  wisprCalls.length = 0;
  await command({ text: 'Ramesh ka kitna baaki hai', lang: 'hi' }, 'voicenoaudio123');
  assert.strictEqual(wisprCalls.length, 0);
});

test('speech cleanup: corrections, shorthand amounts and fillers', () => {
  const p = (t) => parse(t);
  assert.strictEqual(p('Ramesh ne 200 nahi 250 udhaar liye').amount, 250);
  assert.strictEqual(p('Sunita paid 300 sorry 350').amount, 350);
  assert.strictEqual(p('Abdul ne do sau nahi dhai sau liye').amount, 250);
  assert.strictEqual(p('రమేష్ 200 కాదు 300 అప్పు').amount, 300);
  assert.strictEqual(p('umm Ramesh ne 2k udhaar liye').amount, 2000);
  assert.strictEqual(p('Lakshmi ne 1.5 lakh diye').amount, 150000);
  assert.deepStrictEqual(p('uh 200 udhaar').nameTokens, []);
  // A negated entry is not trusted: it will be read back.
  assert.strictEqual(p('Ramesh ne 200 nahi diye').fallback, true);
  assert.strictEqual(p('Ramesh ne 200 nahi 250 udhaar liye').fallback, false);
});
