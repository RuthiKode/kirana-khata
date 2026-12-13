// Server-side speech to text, for the app's microphone (phones whose browser
// cannot recognise speech) and for WhatsApp voice notes. Optional.
//
// Providers are switched on by environment variables only:
//   Sarvam          SARVAM_API_KEY (SARVAM_STT_MODEL, default saaras:v4)
//   Groq Whisper    GROQ_API_KEY (GROQ_STT_MODEL, default whisper-large-v3)
//   Wispr Flow API  WISPR_API_URL + WISPR_API_KEY (invite-only API). Needs ffmpeg to turn a voice note
//                   into the 16 kHz WAV it accepts.
// With nothing configured, enabled() is false and callers fall back to text.

const { spawn } = require('child_process');

// WhatsApp voice notes are OGG/Opus; Wispr takes base64 16 kHz mono WAV.
function toWav16k(buffer) {
  return new Promise((resolve, reject) => {
    const ff = spawn(process.env.FFMPEG_PATH || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-ac', '1', '-ar', '16000', '-f', 'wav', 'pipe:1']);
    const out = [];
    ff.stdout.on('data', (d) => out.push(d));
    ff.on('error', reject);
    ff.on('close', (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`ffmpeg exited ${code}`))));
    ff.stdin.end(buffer);
  });
}

const wispr = {
  name: 'wispr-flow',
  enabled: () => Boolean(process.env.WISPR_API_URL && process.env.WISPR_API_KEY),
  async transcribe(buffer, mime, lang, names = []) {
    const wav = /wav/.test(mime) ? buffer : await toWav16k(buffer);
    const res = await fetch(process.env.WISPR_API_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.WISPR_API_KEY}` },
      body: JSON.stringify({
        audio: wav.toString('base64'),
        // One language forces it; the shop's language plus English allows code-mixing.
        language: lang && lang !== 'en' ? [lang, 'en'] : ['en'],
        // Customer names, so Flow spells them the way the khata has them.
        context: { dictionary_context: names.slice(0, 200) },
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`Wispr API ${res.status}`);
    const data = await res.json();
    return { text: String(data.text || '').trim(), provider: 'wispr-flow', language: data.detected_language || lang };
  },
};

const GROQ_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';

const groq = {
  name: 'groq-whisper',
  enabled: () => Boolean(process.env.GROQ_API_KEY),
  async transcribe(buffer, mime, lang, names = []) {
    const language = String(lang || 'en').split('-')[0];
    const form = new FormData();
    const ext = /(wav|ogg|webm|mp4|mpeg)/.exec(mime)?.[1] || 'ogg';
    form.set('file', new Blob([buffer], { type: mime }), `speech.${ext}`);
    form.set('model', process.env.GROQ_STT_MODEL || 'whisper-large-v3');
    form.set('language', language);
    form.set('temperature', '0');
    form.set('response_format', 'verbose_json');
    // Customer names, so they are spelt the way the khata has them. The model
    // reads about 224 tokens of this, and Groq refuses more than 896 bytes
    // (Indian scripts take three a letter), so whole names are added up to that.
    let prompt = '';
    for (const name of names) {
      const next = prompt ? `${prompt}, ${name}` : name;
      if (Buffer.byteLength(next) <= 800) prompt = next;
    }
    if (prompt) form.set('prompt', prompt);
    const res = await fetch(GROQ_URL, { method: 'POST', headers: { authorization: `Bearer ${process.env.GROQ_API_KEY}` }, body: form, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`Groq API ${res.status}`);
    const data = await res.json();
    // Whisper writes words over silence; say nothing instead.
    const silent = data.segments?.length && data.segments.every((s) => s.no_speech_prob > 0.6);
    return { text: silent ? '' : String(data.text || '').trim(), provider: 'groq-whisper', language };
  },
};

// Built for Indian languages; preferred over Whisper for them.
const sarvam = {
  name: 'sarvam',
  enabled: () => Boolean(process.env.SARVAM_API_KEY),
  async transcribe(buffer, mime, lang, names = []) {
    const code = String(lang || 'en').split('-')[0];
    const language = `${code === 'or' ? 'od' : code}-IN`;
    const form = new FormData();
    const ext = /(wav|ogg|webm|mp4|mpeg)/.exec(mime)?.[1] || 'ogg';
    form.set('file', new Blob([buffer], { type: mime }), `speech.${ext === 'mpeg' ? 'mp3' : ext}`);
    form.set('model', process.env.SARVAM_STT_MODEL || 'saaras:v4');
    form.set('mode', 'transcribe');
    form.set('language_code', language);
    const terms = names.filter((n) => n.length <= 64).slice(0, 50);
    if (terms.length) form.set('keyterms', JSON.stringify(terms));
    const res = await fetch('https://api.sarvam.ai/speech-to-text', { method: 'POST', headers: { 'api-subscription-key': process.env.SARVAM_API_KEY }, body: form, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`Sarvam API ${res.status}`);
    const data = await res.json();
    return { text: String(data.transcript || '').trim(), provider: 'sarvam', language: code };
  },
};

const PROVIDERS = [wispr, sarvam, groq];

function provider() {
  return PROVIDERS.find((p) => p.enabled()) || null;
}

function enabled() {
  return Boolean(provider());
}

// English stays with Whisper where both are set (the English flow was tested on
// it); Indian languages go to Sarvam. The next one takes over if one fails.
function order(lang) {
  const ready = PROVIDERS.filter((p) => p.enabled());
  const english = String(lang || 'en').startsWith('en');
  return english ? [...ready].sort((a, b) => (a === sarvam) - (b === sarvam)) : ready;
}

// Returns { text, provider, language }, or throws if nothing is configured.
async function transcribe(buffer, mime, lang, names) {
  let failure = new Error('No speech service configured');
  for (const p of order(lang)) {
    try { return await p.transcribe(buffer, mime, lang, names); } catch (err) { failure = err; }
  }
  throw failure;
}

module.exports = { enabled, transcribe, provider };
