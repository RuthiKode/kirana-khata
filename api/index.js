// Vercel entry point for the optional live demo. Vercel serves public/ as static
// files and sends /api/* here. The ledger lives in /tmp, so the demo resets
// whenever Vercel starts a fresh instance. Docker / `node server.js` is the real app.
process.env.DATA_DIR = process.env.DATA_DIR || '/tmp/kirana-khata';

const { handler } = require('../server');

module.exports = handler;
