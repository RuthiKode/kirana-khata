// The khata itself: customers and their credit/payment entries, kept in JSON
// files. No database server and no native modules, so Docker always starts.
//
// Every visitor gets a private "space" (a random id kept in their browser), so
// two people trying the same live demo never see or wipe each other's ledger.
// Requests without a space use the shared default ledger (data/khata.json).

const fs = require('fs');
const { cleanPay } = require('./pay');
const path = require('path');
const { AsyncLocalStorage } = require('async_hooks');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'khata.json');
// require() so serverless bundlers always ship the seed with the code.
const SEED = require('../data/seed.json');

const SPACE_RE = /^[a-z0-9]{8,40}$/;
const MAX_SPACES_IN_MEMORY = 300;
const scope = new AsyncLocalStorage();
const spaces = new Map();
const untouched = new Set(); // spaces seeded in this process that nobody has written to yet

function inSpace(id, fn) {
  return scope.run(SPACE_RE.test(String(id || '')) ? id : 'default', fn);
}

function spaceId() {
  return scope.getStore() || 'default';
}

function paths() {
  const id = spaceId();
  if (id === 'default') return { file: DATA_FILE, audio: path.join(DATA_DIR, 'audio') };
  return { file: path.join(DATA_DIR, 'spaces', `${id}.json`), audio: path.join(DATA_DIR, 'spaces', `${id}-audio`) };
}

function load() {
  const id = spaceId();
  if (spaces.has(id)) return spaces.get(id);
  let fresh = false;
  let data;
  try {
    data = JSON.parse(fs.readFileSync(paths().file, 'utf8'));
  } catch {
    data = freshSeed();
    fresh = true;
  }
  spaces.set(id, data);
  if (fresh) { untouched.add(id); save(); }
  if (spaces.size > MAX_SPACES_IN_MEMORY) spaces.delete([...spaces.keys()].find((k) => k !== id));
  return data;
}

// True when this space was created just now (the browser may want to restore its own copy).
function isFresh() {
  load();
  return untouched.has(spaceId());
}

function freshSeed() {
  const seed = JSON.parse(JSON.stringify(SEED));
  const now = Date.now();
  // Seed entries are dated "yesterday" so today's summary starts clean.
  seed.transactions = seed.transactions.map((t, i) => ({ ...t, id: `seed-${i}`, ts: now - 86400000 - i * 3600000 }));
  return seed;
}

// Serialize commands per ledger. Persist the result and its changes in one rename,
// so a lost response (even across a restart) cannot repeat a payment or undo.
const queues = new Map();
const batch = new AsyncLocalStorage();
const COMMAND_WINDOW = 64;

async function runCommand(id, execute) {
  const key = spaceId();
  const previous = queues.get(key) || Promise.resolve();
  const job = previous.catch(() => {}).then(async () => {
    const ledger = load();
    const cached = id && ledger.commands?.find((c) => c.id === id);
    if (cached) return structuredClone(cached.result || { status: 'done', reply: 'Already processed.' });
    const before = structuredClone(ledger);
    const changes = { dirty: false };
    try {
      const result = await batch.run(changes, execute);
      if (id) {
        ledger.commands ||= [];
        ledger.commands.push({ id, result: structuredClone(result) });
        if (ledger.commands.length > COMMAND_WINDOW) ledger.commands.shift();
      }
      if (changes.dirty || id) save();
      return result;
    } catch (err) {
      spaces.set(key, before);
      throw err;
    }
  });
  queues.set(key, job);
  try { return await job; }
  finally { if (queues.get(key) === job) queues.delete(key); }
}

function save() {
  if (batch.getStore()) { batch.getStore().dirty = true; return; }
  const { file } = paths();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(spaces.get(spaceId()), null, 2));
  fs.renameSync(file + '.tmp', file);
}

function reset() {
  untouched.add(spaceId());
  spaces.set(spaceId(), freshSeed());
  save();
  fs.rmSync(paths().audio, { recursive: true, force: true });
  return spaces.get(spaceId());
}

// The browser keeps a copy of its own ledger. If the server lost it (a new
// serverless instance, a wiped disk), the browser can hand it back.
function restore(data) {
  const customers = Array.isArray(data?.customers) ? data.customers : null;
  const transactions = Array.isArray(data?.transactions) ? data.transactions : null;
  if (!customers || !transactions || customers.length > 500 || transactions.length > 5000) return false;
  const ids = new Set();
  const cleanCustomers = [];
  for (const c of customers) {
    if (!c || typeof c.id !== 'string' || typeof c.name !== 'string' || ids.has(c.id)) return false;
    ids.add(c.id);
    cleanCustomers.push({
      id: c.id.slice(0, 40),
      name: c.name.slice(0, 80),
      aliases: Array.isArray(c.aliases) ? c.aliases.filter((a) => typeof a === 'string').map((a) => a.slice(0, 80)).slice(0, 16) : [],
      phone: typeof c.phone === 'string' ? c.phone.replace(/[^\d+]/g, '').slice(0, 16) : '',
      ...(Number(c.limit) > 0 && Number(c.limit) <= 10000000 ? { limit: Number(c.limit) } : {}),
    });
  }
  const cleanTx = [];
  for (const t of transactions) {
    if (!t || !ids.has(t.customerId) || !['credit', 'payment'].includes(t.type)) return false;
    const amount = Number(t.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10000000) return false;
    // Preserve only backward links to a real earlier entry.
    const replaces = t.replaces && cleanTx.some((old) => old.id === t.replaces) ? t.replaces : null;
    cleanTx.push({ ...(replaces ? { replaces } : {}), ...(t.cancelled === true ? { cancelled: true } : {}), id: String(t.id || '').slice(0, 40) || `t${Math.random().toString(36).slice(2, 10)}`, customerId: t.customerId, type: t.type, amount, text: String(t.text || '').slice(0, 200), ts: Number(t.ts) || Date.now(), ...(SOURCES.has(t.source) ? { source: t.source } : {}) });
  }
  const shop = typeof data.shop === 'string' ? data.shop.slice(0, 80) : load().shop;
  const collectionDay = cleanDay(data.collectionDay) || COLLECTION_DAY;
  const commands = Array.isArray(data.commandIds) ? data.commandIds.slice(-COMMAND_WINDOW)
    .filter((id) => typeof id === 'string' && id.length <= 100).map((id) => ({ id })) : [];
  const responses = (Array.isArray(data.responses) ? data.responses.slice(-500) : [])
    .filter((r) => r && RESPONSES.has(r.response) && cleanTx.some((t) => t.id === r.entryId))
    .map((r) => ({ entryId: r.entryId, response: r.response, ts: Number(r.ts) || Date.now() }));
  const pay = cleanPay(data.pay) || { vpa: '', phone: '' };
  spaces.set(spaceId(), { shop, pay, collectionDay, responses, commands, customers: cleanCustomers, transactions: cleanTx });
  untouched.delete(spaceId());
  save();
  return true;
}

// ---------- Voice receipts ----------
// The shopkeeper's own recorded sentence is kept next to each entry, so a
// disputed balance can be settled by playing back what was said at the time.

const AUDIO_TYPES = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3' };
const MAX_AUDIO_BYTES = 600 * 1024;

// Removes a customer with every entry, answer and recording. There is no undo,
// so callers must have asked first.
function removeCustomer(id) {
  const s = load();
  if (!getCustomer(id)) return false;
  const gone = new Set();
  for (const t of s.transactions) {
    if (t.customerId !== id) continue;
    gone.add(t.id);
    const ext = t.audio && AUDIO_TYPES[t.audio];
    if (ext) fs.rmSync(path.join(paths().audio, `${t.id}.${ext}`), { force: true });
  }
  s.customers = s.customers.filter((c) => c.id !== id);
  s.transactions = s.transactions.filter((t) => !gone.has(t.id));
  s.responses = (s.responses || []).filter((r) => !gone.has(r.entryId));
  untouched.delete(spaceId());
  save();
  return true;
}

function attachAudio(txId, dataUrl) {
  const tx = load().transactions.find((t) => t.id === txId);
  const match = /^data:(audio\/[a-z0-9.+-]+)(?:;[^,]*)?;base64,(.+)$/i.exec(String(dataUrl || ''));
  if (!tx || !match) return false;
  const mime = match[1].toLowerCase();
  const ext = AUDIO_TYPES[mime];
  if (!ext) return false;
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > MAX_AUDIO_BYTES) return false;
  fs.mkdirSync(paths().audio, { recursive: true });
  fs.writeFileSync(path.join(paths().audio, `${tx.id}.${ext}`), bytes);
  tx.audio = mime;
  save();
  return true;
}

function audioFor(txId) {
  const tx = load().transactions.find((t) => t.id === txId);
  if (!tx || !tx.audio) return null;
  const file = path.join(paths().audio, `${tx.id}.${AUDIO_TYPES[tx.audio]}`);
  return fs.existsSync(file) ? { file, mime: tx.audio } : null;
}

function customers() {
  return load().customers;
}

// Corrections append a replacement. Originals remain in the audit history.
function activeEntries() {
  const entries = load().transactions;
  const replaced = new Set(entries.map((t) => t.replaces).filter(Boolean));
  return entries.filter((t) => !replaced.has(t.id) && !t.cancelled);
}

function balanceOf(customerId) {
  return activeEntries()
    .filter((t) => t.customerId === customerId)
    .reduce((sum, t) => sum + (t.type === 'credit' ? t.amount : -t.amount), 0);
}

function getCustomer(id) {
  return customers().find((c) => c.id === id) || null;
}

function addCustomer(name, alias) {
  const id = `c${Date.now().toString(36)}`;
  const customer = { id, name, aliases: alias && alias !== name ? [alias] : [], phone: '' };
  load().customers.push(customer);
  untouched.delete(spaceId());
  save();
  return customer;
}



// The most udhaar a customer may owe before the app asks first: their own
// limit if one was set, otherwise the shop's.
function limitOf(customer) {
  const own = Number(customer?.limit);
  if (Number.isFinite(own) && own > 0) return own;
  // No limit unless the shopkeeper sets one for this customer.
  return Infinity;
}

function setLimit(customerId, amount) {
  const customer = getCustomer(customerId);
  if (!customer || !(amount > 0)) return null;
  customer.limit = amount;
  untouched.delete(spaceId());
  save();
  return customer;
}

function setPhone(customerId, phone) {
  const customer = getCustomer(customerId);
  if (!customer) return null;
  customer.phone = phone;
  untouched.delete(spaceId());
  save();
  return customer;
}

// Where customers can pay the shop.
function setPay(data) {
  const pay = cleanPay(data);
  const day = data?.collectionDay ? cleanDay(data.collectionDay) : collectionDay();
  if (!pay || !day) return false;
  load().pay = pay;
  load().collectionDay = day;
  untouched.delete(spaceId());
  save();
  return true;
}

const RESPONSES = new Set(['agree', 'dispute']);

// Appended, never edited; the latest answer for an entry is the one shown.
function respond(entryId, response) {
  const s = load();
  if (!RESPONSES.has(response) || !s.transactions.some((t) => t.id === entryId)) return false;
  s.responses = [...(s.responses || []), { entryId, response, ts: Date.now() }].slice(-500);
  untouched.delete(spaceId());
  save();
  return true;
}

function responseOf(entryId) {
  return load().responses?.findLast((r) => r.entryId === entryId)?.response || null;
}

function addTransaction(customerId, type, amount, text, replaces = null, cancelled = false) {
  const tx = { id: `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, customerId, type, amount, text: text || '', ts: Date.now() };
  if (replaces) tx.replaces = replaces;
  if (cancelled) tx.cancelled = true;
  load().transactions.push(tx);
  untouched.delete(spaceId());
  save();
  return tx;
}

// A manual change or cancellation from the customer's khata. Nothing is erased:
// a new entry replaces the old one, and a cancelled one counts for nothing.
function amend(txId, { amount, type, cancel } = {}) {
  const old = activeEntries().find((t) => t.id === txId);
  if (!old) return null;
  if (cancel) return addTransaction(old.customerId, old.type, old.amount, 'Cancelled by hand', old.id, true);
  if (!['credit', 'payment'].includes(type) || !Number.isSafeInteger(amount) || amount <= 0 || amount > 10000000) return null;
  return addTransaction(old.customerId, type, amount, 'Changed by hand', old.id);
}

// Small per-ledger settings, e.g. a WhatsApp sender's language and the
// question the app is waiting on. Read with meta(key), write with meta(key, value).
function meta(key, value) {
  const s = load();
  s.meta = s.meta || {};
  if (value === undefined) return s.meta[key];
  if (value === null) delete s.meta[key]; else s.meta[key] = value;
  save();
  return value;
}

// Where an entry came from: browser speech, Wispr Flow, typing or WhatsApp.
const SOURCES = new Set(['browser', 'wispr-flow', 'groq-whisper', 'sarvam', 'typed', 'whatsapp']);

function tagSource(txId, source) {
  const tx = load().transactions.find((t) => t.id === txId);
  if (!tx || !SOURCES.has(source)) return false;
  tx.source = source;
  save();
  return true;
}

function undoLast() {
  const s = load();
  const idx = s.transactions.map((t) => !String(t.id).startsWith('seed-')).lastIndexOf(true);
  if (idx === -1) return null;
  if (s.transactions[idx].replaces) {
    const original = s.transactions.find((t) => t.id === s.transactions[idx].replaces);
    return addTransaction(original.customerId, original.type, original.amount, 'Undo correction', s.transactions[idx].id, original.cancelled);
  }
  const [removed] = s.transactions.splice(idx, 1);
  if (removed.audio) fs.rmSync(path.join(paths().audio, `${removed.id}.${AUDIO_TYPES[removed.audio]}`), { force: true });
  save();
  return removed;
}

function isToday(ts) {
  const d = new Date(ts);
  const now = new Date();
  return d.toDateString() === now.toDateString();
}

function summary() {
  const s = load();
  const today = activeEntries().filter((t) => isToday(t.ts));
  const credit = today.filter((t) => t.type === 'credit').reduce((a, t) => a + t.amount, 0);
  const collected = today.filter((t) => t.type === 'payment').reduce((a, t) => a + t.amount, 0);
  const total = s.customers.reduce((a, c) => a + Math.max(0, balanceOf(c.id)), 0);
  return { credit, collected, total, entries: today.length };
}

function topDues(limit = 3) {
  return customers()
    .map((c) => ({ customer: c, balance: balanceOf(c.id) }))
    .filter((d) => d.balance > 0)
    .sort((a, b) => b.balance - a.balance)
    .slice(0, limit);
}

// Udhaar is collected once a month, by default on the 10th. Each credit is due
// on the first collection day after it was given, in Indian time.
const COLLECTION_DAY = 10;
const IST = 330 * 60000;
const cleanDay = (d) => (Number.isInteger(Number(d)) && d >= 1 && d <= 28 ? Number(d) : null);
const collectionDay = () => load().collectionDay || COLLECTION_DAY;

function dueFor(ts, day = collectionDay()) {
  const d = new Date(ts + IST);
  const month = d.getUTCMonth() + (d.getUTCDate() >= day ? 1 : 0);
  return Date.UTC(d.getUTCFullYear(), month, day, 23, 59, 59) - IST;
}

const historyOf = (customerId) => activeEntries().filter((t) => t.customerId === customerId).sort((a, b) => a.ts - b.ts);

// Payments settle the oldest credit first, the way a shopkeeper thinks about it.
function settle(open, t) {
  if (t.type === 'credit') { open.push({ ts: t.ts, left: t.amount }); return; }
  let pay = t.amount;
  while (pay > 0 && open.length) {
    const take = Math.min(pay, open[0].left);
    open[0].left -= take;
    pay -= take;
    if (open[0].left === 0) open.shift();
  }
}

function oldestOpen(customerId) {
  const open = [];
  for (const t of historyOf(customerId)) settle(open, t);
  return open[0]?.ts ?? null;
}

// How many days the oldest unpaid credit has been waiting.
function overdueDays(customerId, now = Date.now()) {
  const ts = oldestOpen(customerId);
  return ts === null ? 0 : Math.max(0, Math.floor((now - ts) / 86400000));
}

// When what is owed now is due, and how many days past that it is.
function dueInfo(customerId, now = Date.now()) {
  const ts = oldestOpen(customerId);
  const due = ts === null ? null : dueFor(ts);
  return { due, lateDays: due !== null && now > due ? Math.ceil((now - due) / 86400000) : 0 };
}

// One customer's full history with a running balance, for the statement page.
function statementFor(customerId) {
  const customer = getCustomer(customerId);
  if (!customer) return null;
  let running = 0;
  const open = [];
  const entries = historyOf(customerId).map((t) => {
    const due = open.length ? dueFor(open[0].ts) : null;
    settle(open, t);
    running += t.type === 'credit' ? t.amount : -t.amount;
    const partial = t.type === 'payment' && running > 0 && due !== null && t.ts <= due;
    return { id: t.id, ts: t.ts, type: t.type, amount: t.amount, balance: running, partial, audio: Boolean(t.audio), source: t.source || null, response: responseOf(t.id) };
  });
  return { shop: load().shop, pay: load().pay, customer, balance: running, overdueDays: overdueDays(customerId), ...dueInfo(customerId), entries };
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Plain CSV of the whole khata, so the shopkeeper's accountant can open it in Excel.
function exportCsv() {
  const s = load();
  const rows = [['Date', 'Customer', 'Type', 'Amount (INR)', 'Voice receipt', 'Entered by']];
  for (const t of activeEntries().sort((a, b) => a.ts - b.ts)) {
    rows.push([new Date(t.ts).toISOString(), getCustomer(t.customerId)?.name || '?', t.type === 'credit' ? 'Udhaar given' : 'Payment received', t.amount, t.audio ? 'yes' : 'no', { browser: 'Browser speech', 'wispr-flow': 'Wispr Flow', 'groq-whisper': 'Groq Whisper', sarvam: 'Sarvam', typed: 'Typed', whatsapp: 'WhatsApp' }[t.source] || '']);
  }
  rows.push([], ['Customer', 'Balance due (INR)', 'Days overdue']);
  for (const c of s.customers) rows.push([c.name, balanceOf(c.id), overdueDays(c.id)]);
  return '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

// Everything except the audio, so the browser can keep a copy of its own khata.
function backup() {
  const s = load();
  return { commandIds: (s.commands || []).map((c) => c.id), shop: s.shop, pay: s.pay, collectionDay: s.collectionDay, customers: s.customers, transactions: s.transactions.map(({ audio, ...t }) => t), responses: s.responses || [] };
}

function snapshot() {
  const s = load();
  return {
    shop: s.shop,
    pay: s.pay || { vpa: '', phone: '' },
    collectionDay: collectionDay(),
    customers: s.customers.map((c) => ({ ...c, balance: balanceOf(c.id), overdueDays: overdueDays(c.id), limit: c.limit || null, ...dueInfo(c.id) })).sort((a, b) => b.balance - a.balance),
    transactions: s.transactions.slice(-25).reverse().map((t) => ({ ...t, superseded: s.transactions.some((x) => x.replaces === t.id), response: responseOf(t.id), name: getCustomer(t.customerId)?.name || '?' })),
    summary: summary(),
  };
}

module.exports = { removeCustomer, dueFor, dueInfo, collectionDay, setPay, amend, save, runCommand, activeEntries, meta, SOURCES, tagSource, limitOf, setLimit, setPhone, respond, backup, statementFor, exportCsv, overdueDays, inSpace, spaceId, isFresh, restore, attachAudio, audioFor, load, reset, customers, getCustomer, addCustomer, addTransaction, undoLast, balanceOf, summary, topDues, snapshot };
