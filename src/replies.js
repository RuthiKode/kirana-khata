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
    help: () => say('help'),
    batchLine: (name, kind, a) => say(kind === 'payment' ? 'batchPayment' : 'batchCredit', { name, amount: rs(a) }),
    batchAsk: (list, count) => say('batchAsk', { list, count }),
    batchSaved: (count) => say('batchSaved', { count }),
    deleteAsk: (name, b) => say('deleteAsk', { name, balance: rs(b) }),
    deleted: (name) => say('deleted', { name }),
    newPhone: (name) => say('newPhone', { name }),
    phoneAgain: () => say('phoneAgain'),
    billsAsk: (count, total, missing) => say('billsAsk', { count, total: rs(total), missing }),
    billsNone: () => say('billsNone'),
    billsSent: (count, failed) => say('billsSent', { count, failed }),
    billsTap: (count) => say('billsTap', { count }),
    billDue: () => say('billDue'),
    editHint: (name) => say('editHint', { name }),
    noName: () => say('noName'),
    notFound: (name) => say('notFound', { name }),
    choose: (first, opts) => say('choose', { first, options: opts.join(or) }),
    confirm: (name, a) => say('confirm', { name, amount: rs(a) }),
    overLimit: (name, b, l) => say('overLimit', { name, balance: rs(b), limit: rs(l) }),
    limitSet: (name, l) => say('limitSet', { name, limit: rs(l) }),
    newCustomer: (name) => say('newCustomer', { name }),
    cancelled: () => say('cancelled'),
    yesOrNo: () => say('yesOrNo'),
    invalidAmount: () => say('invalidAmount'),
    setLimitAsk: (name, a) => say('setLimitAsk', { name, amount: rs(a) }),
    entryChanged: () => say('entryChanged'),
    overLimitTag: () => say('overLimitTag'),
    duplicateTag: () => say('duplicateTag'),
    recentDuplicate: () => say('recentDuplicate'),
    correctionAsk: (old, oldAmount, name, a, b) => say('correctionAsk', { old, oldAmount: rs(oldAmount), name, amount: rs(a), balance: rs(b) }),
    correctionSaved: () => say('correctionSaved'),
    compoundAsk: (name, p, c, a, total) => say('compoundAsk', { name, purchase: rs(p), cash: rs(c), credit: rs(a), total: rs(total) }),
    repeatFull: () => say('repeatFull'),
    lastPaid: (name, a) => say('lastPaid', { name, amount: rs(a) }),
    noPayment: (name) => say('noPayment', { name }),
    createBeforeMove: (name) => say('createBeforeMove', { name }),
    expired: () => say('expired'),
    repeatChoice: () => say('repeatChoice'),
    repeatCommand: () => say('repeatCommand'),
    holdGoods: () => say('holdGoods'),
    oneAtATime: () => say('oneAtATime'),
    summaryExtra: (net, late) => say('summaryExtra', { net: rs(net), late }),
    summaryNet: (net) => say('summaryNet', { net: rs(net) }),
    settleAsk: (name, a) => say('settleAsk', { name, amount: rs(a) }),
    phoneAsk: (name, phone) => say('phoneAsk', { name, phone }),
    phoneSaved: (name, phone) => say('phoneSaved', { name, phone }),
    customerAdded: (name) => say('customerAdded', { name }),
    customerExists: (name) => say('customerExists', { name }),
    readBack: (name, kind, a) => say(kind === 'payment' ? 'readBackPayment' : 'readBackCredit', { name, amount: rs(a) }),
    receipt: (name, kind, a, b, shop) => say(kind === 'credit' ? 'receiptCredit' : 'receiptPayment', { name, amount: rs(a), balance: rs(b), shop }),
    message: (name, b, shop) => say('message', { name, balance: rs(b), shop }),
  };
  const out = Object.fromEntries(Object.entries(r).map(([k, fn]) => [k, tagged(k, fn)]));
  // Several sentences in one reply ("Over limit." + the read-back).
  out.join = tagged('join', (...parts) => parts.map(String).join(' '));
  return out;
}

// The same reply in English, for the second line on screen.
function inEnglish(say) {
  if (!say || !say.key) return null;
  if (say.key === 'join') return say.args.map((a) => inEnglish(a)).join(' ');
  return String(replies(DEFAULT)[say.key](...say.args));
}

module.exports = { replies, inEnglish, LANGS: CODES, rs };
