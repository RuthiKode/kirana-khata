// Short spoken replies, written in each language's own script so the browser's
// voice for that language reads them naturally. The text is in each language
// pack (replies.*) as templates like "{name}, {amount} उधार लिखा।"; a missing
// template falls back to English.

const { PACKS, CODES, DEFAULT } = require('./langs');

const rs = (n) => `₹${Number(n).toLocaleString('en-IN')}`;

function fill(template, vars) {
  return String(template).replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
}

// Each reply remembers which template and values made it, so the server can
// also send the same reply in English for the bilingual screen.
function tagged(key, fn) {
  return (...args) => Object.assign(new String(fn(...args)), { key, args });
}

function replies(lang) {
  const own = (PACKS[lang] || PACKS[DEFAULT]).replies;
  const en = PACKS[DEFAULT].replies;
  const say = (key, vars = {}) => fill(own[key] ?? en[key], vars);
  const or = own.or ?? en.or;
  const r = {
    credit: (name, a, b) => say('credit', { name, amount: rs(a), balance: rs(b) }),
    payment: (name, a, b) => say('payment', { name, amount: rs(a), balance: rs(b) }),
    balance: (name, b) => (b > 0 ? say('balance', { name, balance: rs(b) }) : say('balanceZero', { name })),
    dues: (list) => (list ? say('dues', { list }) : say('duesNone')),
    remind: (name) => say('remind', { name }),
    summary: (c, p, t) => say('summary', { credit: rs(c), collected: rs(p), total: rs(t) }),
    undo: () => say('undo'),
    undoNone: () => say('undoNone'),
    unknown: () => say('unknown'),
    noName: () => say('noName'),
    notFound: (name) => say('notFound', { name }),
    choose: (first, opts) => say('choose', { first, options: opts.join(or) }),
    confirm: (name, a) => say('confirm', { name, amount: rs(a) }),
    overLimit: (name, b, l) => say('overLimit', { name, balance: rs(b), limit: rs(l) }),
    limitSet: (name, l) => say('limitSet', { name, limit: rs(l) }),
    newCustomer: (name) => say('newCustomer', { name }),
    cancelled: () => say('cancelled'),
    yesOrNo: () => say('yesOrNo'),
    readBack: (name, kind, a) => say(kind === 'payment' ? 'readBackPayment' : 'readBackCredit', { name, amount: rs(a) }),
    receipt: (name, kind, a, b, shop) => say(kind === 'credit' ? 'receiptCredit' : 'receiptPayment', { name, amount: rs(a), balance: rs(b), shop }),
    message: (name, b, shop) => say('message', { name, balance: rs(b), shop }),
  };
  return Object.fromEntries(Object.entries(r).map(([k, fn]) => [k, tagged(k, fn)]));
}

// The same reply in English, for the second line on screen.
function inEnglish(say) {
  if (!say || !say.key) return null;
  return String(replies(DEFAULT)[say.key](...say.args));
}

module.exports = { replies, inEnglish, LANGS: CODES, rs };
