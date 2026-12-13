// Private customer links. A statement link must not reveal the ledger id (that
// id opens the whole shop's khata), so the ledger and customer travel inside
// one encrypted, tamper-proof token.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
let cached;

// PENDING_SECRET on a deployment; otherwise a random key kept with the data.
function key() {
  if (cached) return cached;
  let secret = process.env.PENDING_SECRET;
  if (!secret) {
    const file = path.join(DATA_DIR, '.secret');
    fs.mkdirSync(DATA_DIR, { recursive: true });
    try { fs.writeFileSync(file, crypto.randomBytes(32).toString('hex'), { flag: 'wx' }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    secret = fs.readFileSync(file, 'utf8');
  }
  cached = crypto.createHash('sha256').update(`link:${secret}`).digest();
  return cached;
}

function seal(space, customerId) {
  return sealData([space, customerId]);
}

function sealData(data) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(data), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url');
}

function open(token) {
  const data = openData(token);
  if (!Array.isArray(data)) return null;
  const [space, customerId] = data;
  return { space, customerId };
}

function openData(token) {
  try {
    const raw = Buffer.from(String(token), 'base64url');
    const d = crypto.createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8'));
  } catch {
    return null;
  }
}

module.exports = { seal, open, sealData, openData };
