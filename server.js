// Kirana Khata server: static frontend + a small JSON API.
// Uses only Node's built-in modules, so it starts with no install step and no keys.

const http = require('http');
const fs = require('fs');
const path = require('path');
const store = require('./src/store');
const engine = require('./src/engine');
const llm = require('./src/llm');
const { LANGS } = require('./src/replies');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon' };

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}

function readBody(req) {
  // Vercel's runtime has already parsed the body; plain Node hasn't.
  if (req.body !== undefined) return Promise.resolve(typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {});
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1000000) reject(new Error('too large'));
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
  return { ...store.snapshot(), ai: { enabled: llm.enabled(), model: llm.enabled() ? llm.MODEL : null }, confirmAbove: engine.CONFIRM_ABOVE };
}

const routes = {
  'GET /api/state': async () => state(),
  'GET /api/health': async () => ({ ok: true }),
  'POST /api/command': async (body) => {
    const lang = LANGS.includes(body.lang) ? body.lang : 'hi';
    const result = await engine.handle(String(body.text || '').slice(0, 500), lang, body.pending || null);
    // Voice receipt: keep the shopkeeper's recorded sentence with the new entry.
    if (result.transactionId && body.audio) result.receipt = store.attachAudio(result.transactionId, body.audio);
    return { ...result, state: state() };
  },
  'POST /api/undo': async (body) => {
    const lang = LANGS.includes(body.lang) ? body.lang : 'hi';
    const result = await engine.handle('undo', lang, null);
    return { ...result, state: state() };
  },
  'POST /api/reset': async () => {
    store.reset();
    return { ok: true, state: state() };
  },
};

function serveAudio(req, res) {
  const id = new URL(req.url, 'http://x').searchParams.get('id') || '';
  const audio = /^t[a-z0-9]+$/.test(id) ? store.audioFor(id) : null;
  if (!audio) return send(res, 404, { error: 'no recording' });
  res.writeHead(200, { 'content-type': audio.mime, 'cache-control': 'no-store' });
  fs.createReadStream(audio.file).pipe(res);
}

async function handler(req, res) {
  if (req.method === 'GET' && new URL(req.url, 'http://x').pathname === '/api/audio') return serveAudio(req, res);
  const key = `${req.method} ${new URL(req.url, 'http://x').pathname}`;
  const route = routes[key];
  if (!route) {
    if (req.method === 'GET') return serveStatic(req, res);
    return send(res, 404, { error: 'not found' });
  }
  try {
    const body = req.method === 'POST' ? await readBody(req) : {};
    send(res, 200, await route(body));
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
