// Kirana Khata server: static frontend + a small JSON API.
// Uses only Node's built-in modules, so it starts with no install step and no keys.

const http = require('http');
const fs = require('fs');
const path = require('path');
const store = require('./src/store');
const engine = require('./src/engine');
const llm = require('./src/llm');
const { LANGS, inEnglish, replies } = require('./src/replies');
const langs = require('./src/langs');
const { renderStatement } = require('./src/statement');
const whatsapp = require('./src/whatsapp');
const asr = require('./src/asr');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon' };

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  // Objects are sent as JSON; strings and file buffers (static .json files too) as they are.
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

// The exact bytes Meta sent, needed to check the webhook signature. Read before
// anything touches req.body (on Vercel, reading req.body consumes the stream).
function rawBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.setEncoding?.('utf8');
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1000000) reject(new Error('too large'));
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function readBody(req) {
  // Vercel's runtime has already parsed the body; plain Node hasn't.
  if (req.body !== undefined) return Promise.resolve(typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {});
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      // Room for ~30 s of 16 kHz WAV for the server speech service, plus the voice receipt.
      if (data.length > 3500000) reject(new Error('too large'));
    });
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new Error('bad json')); }
    });
  });
}

function serveStatic(req, res) {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path.normalize(path.join(PUBLIC_DIR, urlPath === '/' ? 'index.html' : urlPath));
  if (!file.startsWith(PUBLIC_DIR)) return send(res, 403, { error: 'forbidden' });
  fs.readFile(file, (err, content) => {
    if (err) return send(res, 404, { error: 'not found' });
    send(res, 200, content, TYPES[path.extname(file)] || 'application/octet-stream');
  });
}

function state() {
  return { ...store.snapshot(), fresh: store.isFresh(), space: store.spaceId(), voice: { server: asr.provider()?.name || null }, backup: store.backup(), ai: { enabled: llm.enabled(), model: llm.enabled() ? llm.MODEL : null }, confirmAbove: engine.CONFIRM_ABOVE };
}

const routes = {
  'GET /api/state': async () => state(),
  'GET /api/health': async () => ({ ok: true }),
  'GET /api/langs': async () => ({ default: langs.DEFAULT, langs: langs.list() }),
  'POST /api/command': async (body) => {
    const lang = LANGS.includes(body.lang) ? body.lang : langs.DEFAULT;
    // alts: the browser's other guesses for the same speech; the engine picks the best.
    let text = String(body.text || '').slice(0, 500);
    let alts = Array.isArray(body.alts) ? body.alts.slice(0, 4).map((a) => String(a).slice(0, 500)) : [];
    // With a server speech service (Wispr Flow), the recorded 16 kHz audio is
    // transcribed here: its text leads, the browser's guesses become backups.
    let heardBy = text ? 'browser' : null;
    const wav = /^data:audio\/wav;base64,/.test(body.wav || '') ? Buffer.from(body.wav.split(',')[1], 'base64') : null;
    if (wav && wav.length > 1000 && asr.enabled()) {
      try {
        const names = store.customers().flatMap((c) => [c.name, ...(c.aliases || [])]);
        const heard = await asr.transcribe(wav, 'audio/wav', lang, names);
        if (heard.text) {
          if (text) alts = [text, ...alts];
          text = heard.text.slice(0, 500);
          heardBy = heard.provider;
        }
      } catch { /* keep the browser's text */ }
    }
    if (!text) return { status: 'done', reply: replies(lang).unknown(), heardBy, state: state() };
    const result = await engine.handle(text, lang, body.pending || null, { alts });
    result.heardBy = heardBy;
    result.heard = text;
    // Voice receipt: keep the shopkeeper's recorded sentence with the new entry.
    if (result.transactionId && body.audio) result.receipt = store.attachAudio(result.transactionId, body.audio);
    if (result.transactionId && body.source) store.tagSource(result.transactionId, String(body.source));
    if (lang !== langs.DEFAULT) result.replyEn = inEnglish(result.say);
    delete result.say;
    return { ...result, state: state() };
  },
  'POST /api/undo': async (body) => {
    const lang = LANGS.includes(body.lang) ? body.lang : langs.DEFAULT;
    const result = await engine.handle('undo', lang, null);
    if (lang !== langs.DEFAULT) result.replyEn = inEnglish(result.say);
    delete result.say;
    return { ...result, state: state() };
  },
  'POST /api/restore': async (body) => {
    // The browser hands back its own copy when the server has lost this visitor's ledger.
    if (!store.isFresh() || !store.restore(body)) return { ok: false, state: state() };
    return { ok: true, state: state() };
  },
  'POST /api/reset': async () => {
    store.reset();
    return { ok: true, state: state() };
  },
};

function serveCsv(res) {
  res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="kirana-khata.csv"', 'cache-control': 'no-store' });
  res.end(store.exportCsv());
}

function serveStatement(req, res) {
  const st = store.statementFor(new URL(req.url, 'http://x').searchParams.get('c') || '');
  if (!st) return send(res, 404, '<p>Statement not found.</p>', 'text/html; charset=utf-8');
  send(res, 200, renderStatement(st, store.spaceId()), 'text/html; charset=utf-8');
}

function serveAudio(req, res) {
  const id = new URL(req.url, 'http://x').searchParams.get('id') || '';
  const audio = /^t[a-z0-9]+$/.test(id) ? store.audioFor(id) : null;
  if (!audio) return send(res, 404, { error: 'no recording' });
  res.writeHead(200, { 'content-type': audio.mime, 'cache-control': 'no-store' });
  fs.createReadStream(audio.file).pipe(res);
}

// A visitor's private ledger is named by an id kept in their browser: sent as a
// header by the app, or as ?s= on links that can't carry headers (audio, CSV, statements).
function spaceOf(req) {
  const url = new URL(req.url, 'http://x');
  return String(req.headers['x-space'] || url.searchParams.get('s') || '');
}

function handler(req, res) {
  return store.inSpace(spaceOf(req), () => route(req, res));
}

async function route(req, res) {
  const pathname = new URL(req.url, 'http://x').pathname;
  if (req.method === 'GET' && pathname === '/api/audio') return serveAudio(req, res);
  if (req.method === 'GET' && pathname === '/api/export.csv') return serveCsv(res);
  if (req.method === 'GET' && pathname === '/statement') return serveStatement(req, res);
  if (pathname === '/api/whatsapp') {
    if (req.method === 'GET') {
      const out = whatsapp.verify(new URL(req.url, 'http://x').searchParams);
      return send(res, out.status, out.body, 'text/plain; charset=utf-8');
    }
    if (req.method === 'POST') {
      const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0];
      const out = await whatsapp.receive(await rawBody(req), req.headers['x-hub-signature-256'], `${proto}://${req.headers.host}`);
      return send(res, out.status, { ok: out.status === 200, handled: out.handled.length });
    }
  }
  if (req.method === 'GET' && pathname === '/api/customer') {
    // One customer's full khata (every entry, running balance) for the customer page.
    const st = store.statementFor(new URL(req.url, 'http://x').searchParams.get('c') || '');
    return st ? send(res, 200, { ...st, limit: store.limitOf(st.customer) }) : send(res, 404, { error: 'no such customer' });
  }
  const key = `${req.method} ${pathname}`;
  const action = routes[key];
  if (!action) {
    if (req.method === 'GET') return serveStatic(req, res);
    return send(res, 404, { error: 'not found' });
  }
  try {
    const body = req.method === 'POST' ? await readBody(req) : {};
    send(res, 200, await action(body));
  } catch (err) {
    send(res, 400, { error: err.message });
  }
}

const server = http.createServer(handler);

if (require.main === module) {
  store.load();
  server.listen(PORT, () => {
    console.log(`Kirana Khata running on http://localhost:${PORT}`);
    console.log(llm.enabled() ? `AI fallback on (${llm.MODEL})` : 'AI fallback off: ANTHROPIC_API_KEY not set (rules only)');
  });
}

module.exports = { server, handler };
