// Server speech to text with Groq Whisper, stubbed: no key, no network.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'khata-groq-'));
delete process.env.WISPR_API_URL;
process.env.GROQ_API_KEY = 'test-key';
const { server } = require('../server');

const calls = [];
const replies = [];
const realFetch = global.fetch;
global.fetch = async (url, opts) => {
  if (!String(url).startsWith('https://api.groq.com/')) return realFetch(url, opts);
  calls.push(opts);
  const next = replies.shift() || { status: 200, json: { text: '' } };
  return new Response(JSON.stringify(next.json), { status: next.status });
};

let base;
test.before(async () => {
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); global.fetch = realFetch; });

const wav = `data:audio/wav;base64,${Buffer.alloc(4000).toString('base64')}`;
const command = async (body, space) => (await realFetch(`${base}/api/command`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-space': space }, body: JSON.stringify(body) })).json();

test('audio alone, as a phone sends it, is transcribed and saved', async () => {
  replies.push({ status: 200, json: { text: 'Ramesh ne 100 diye', segments: [{ no_speech_prob: 0.01 }] } });
  const r = await command({ text: '', lang: 'hi', wav }, 'groqaudio12345');
  assert.strictEqual(r.heardBy, 'groq-whisper');
  assert.strictEqual(r.amount, 100);
  const form = calls.at(-1).body;
  assert.strictEqual(form.get('model'), 'whisper-large-v3');
  assert.strictEqual(form.get('language'), 'hi');
  assert.match(form.get('prompt'), /Ramesh/);
  assert.strictEqual(form.get('file').name, 'speech.wav');
});

test('words invented over silence are dropped', async () => {
  replies.push({ status: 200, json: { text: 'Thank you.', segments: [{ no_speech_prob: 0.9 }] } });
  const r = await command({ text: '', lang: 'en', wav }, 'groqsilent1234');
  assert.strictEqual(r.heardBy, null);
  assert.strictEqual(r.transactionId, undefined);
});

test('if Groq fails, the browser text is used', async () => {
  replies.push({ status: 429, json: {} });
  const r = await command({ text: 'Sunita ne 100 diye', lang: 'hi', wav }, 'groqfail123456');
  assert.strictEqual(r.heardBy, 'browser');
  assert.strictEqual(r.amount, 100);
});

test('a long list of Indian-script names stays within Groq\'s prompt limit', async () => {
  replies.push({ status: 200, json: { text: 'ok' } });
  await require('../src/asr').transcribe(Buffer.alloc(100), 'audio/wav', 'hi', Array.from({ length: 80 }, () => 'रमेश कुमार'));
  assert.ok(Buffer.byteLength(calls.at(-1).body.get('prompt')) <= 896);
});
