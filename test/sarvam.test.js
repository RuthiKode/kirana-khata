// Which speech service hears which language, with both stubbed.
const test = require('node:test');
const assert = require('node:assert');

delete process.env.WISPR_API_URL;
process.env.SARVAM_API_KEY = 'test';
process.env.GROQ_API_KEY = 'test';
const asr = require('../src/asr');

const calls = [];
let sarvamDown = false;
global.fetch = async (url, opts) => {
  const sarvam = String(url).includes('sarvam');
  calls.push({ sarvam, form: opts.body });
  if (sarvam && sarvamDown) return new Response('{}', { status: 500 });
  return new Response(JSON.stringify(sarvam ? { transcript: 's' } : { text: 'g' }), { status: 200 });
};
const hear = (lang) => asr.transcribe(Buffer.alloc(100), 'audio/wav', lang, ['रमेश']);

test('Indian languages go to Sarvam, English to Whisper', async () => {
  assert.strictEqual((await hear('hi')).provider, 'sarvam');
  const { form } = calls.at(-1);
  assert.strictEqual(form.get('language_code'), 'hi-IN');
  assert.deepStrictEqual(JSON.parse(form.get('keyterms')), ['रमेश']);
  assert.strictEqual((await hear('en-gb')).provider, 'groq-whisper');
});

test('if Sarvam fails, Whisper takes over', async () => {
  sarvamDown = true;
  assert.strictEqual((await hear('te')).provider, 'groq-whisper');
});
