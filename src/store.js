// The khata itself: customers and their credit/payment entries, kept in one
// JSON file. No database server and no native modules, so Docker always starts.

const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'khata.json');
// require() so serverless bundlers always ship the seed with the code.
const SEED = require('../data/seed.json');

let state = null;

function load() {
  if (state) return state;
  try {
    state = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    state = freshSeed();
    save();
  }
  return state;
}

function freshSeed() {
  const seed = JSON.parse(JSON.stringify(SEED));
  const now = Date.now();
  // Seed entries are dated "yesterday" so today's summary starts clean.
  seed.transactions = seed.transactions.map((t, i) => ({ ...t, id: `seed-${i}`, ts: now - 86400000 - i * 3600000 }));
  return seed;
}

function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2));
}

function reset() {
  state = freshSeed();
  save();
  return state;
}

function customers() {
  return load().customers;
}

function balanceOf(customerId) {
  return load().transactions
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
  save();
  return customer;
}

function addTransaction(customerId, type, amount, text) {
  const tx = { id: `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, customerId, type, amount, text: text || '', ts: Date.now() };
  load().transactions.push(tx);
  save();
  return tx;
}

function undoLast() {
  const s = load();
  const idx = s.transactions.map((t) => !String(t.id).startsWith('seed-')).lastIndexOf(true);
  if (idx === -1) return null;
  const [removed] = s.transactions.splice(idx, 1);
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
  const today = s.transactions.filter((t) => isToday(t.ts));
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

function snapshot() {
  const s = load();
  return {
    shop: s.shop,
    customers: s.customers.map((c) => ({ ...c, balance: balanceOf(c.id) })).sort((a, b) => b.balance - a.balance),
    transactions: s.transactions.slice(-25).reverse().map((t) => ({ ...t, name: getCustomer(t.customerId)?.name || '?' })),
    summary: summary(),
  };
}

module.exports = { load, reset, customers, getCustomer, addCustomer, addTransaction, undoLast, balanceOf, summary, topDues, snapshot };
