// Server-side speech to text, for audio that does not come from a browser
// (WhatsApp voice notes). The app itself uses the browser's speech service or
// Wispr Flow as a keyboard, so this is optional.
//
// Providers are switched on by environment variables only:
//   Wispr Flow API  WISPR_API_URL + WISPR_API_KEY (invite-only API; see
//                   docs/finale-plan.md). Needs ffmpeg to turn a voice note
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

const PROVIDERS = [wispr];

function provider() {
  return PROVIDERS.find((p) => p.enabled()) || null;
}

function enabled() {
  return Boolean(provider());
}

// Returns { text, provider, language }, or throws if nothing is configured.
async function transcribe(buffer, mime, lang, names) {
  const p = provider();
  if (!p) throw new Error('No speech service configured');
  return p.transcribe(buffer, mime, lang, names);
}

module.exports = { enabled, transcribe, provider };
