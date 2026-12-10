// Turns one spoken sentence into a ledger action and a spoken reply.
// Multi-turn steps (pick a customer, confirm a big amount, add a new customer)
// come back as a `pending` object that the browser sends with the next sentence.

const store = require('./store');
const { parse, matchCustomers, pickOption, yesNo, displayName } = require('./parser');
const { normalize } = require('./translit');
const { replies } = require('./replies');
const llm = require('./llm');

const CONFIRM_ABOVE = 10000;

function nameIn(customer, lang) {
  const scripts = { hi: /[ऀ-ॿ]/, mr: /[ऀ-ॿ]/, bn: /[ঀ-৿]/, ta: /[஀-௿]/, te: /[ఀ-౿]/ };
  const re = scripts[lang];
  const alias = re && (customer.aliases || []).find((a) => re.test(a));
  return alias || customer.name;
}

// Every message a customer receives carries a small tag, so each reminder or
// receipt also tells another shopkeeper about the app.
const TAG = '\n📒 Kirana Khata';

function reminderLinks(customer, message) {
  message += TAG;
  const text = encodeURIComponent(message);
  const phone = (customer.phone || '').replace(/\D/g, '');
  return {
    whatsapp: `https://wa.me/${phone}?text=${text}`,
    sms: `sms:${phone}?body=${text}`,
    message,
    phone,
  };
}

// Applies a ledger action that has a known customer.
function apply(action, lang, { confirmed = false } = {}) {
  const r = replies(lang);
  const customer = store.getCustomer(action.customerId);
  const name = nameIn(customer, lang);

  if (action.kind === 'balance') {
    return { status: 'done', reply: r.balance(name, store.balanceOf(customer.id)), customerId: customer.id };
  }
  if (action.kind === 'remind') {
    const balance = store.balanceOf(customer.id);
    const message = r.message(name, balance, store.load().shop);
    return { status: 'done', reply: r.remind(name), customerId: customer.id, reminder: reminderLinks(customer, message) };
  }
  if (action.kind === 'limit') {
    store.setLimit(customer.id, action.amount);
    return { status: 'done', reply: r.limitSet(name, action.amount), customerId: customer.id, limit: action.amount };
  }
  // One question covers both checks: a big amount, or udhaar past the customer's limit.
  const after = store.balanceOf(customer.id) + action.amount;
  const limit = store.limitOf(customer);
  const overLimit = action.kind === 'credit' && after > limit;
  if ((overLimit || action.amount > CONFIRM_ABOVE) && !confirmed) {
    const reply = overLimit ? r.overLimit(name, after, limit) : r.confirm(name, action.amount);
    return { status: 'pending', reply, pending: { type: 'confirm', reason: overLimit ? 'limit' : 'large', action }, customerId: customer.id };
  }
  const tx = store.addTransaction(customer.id, action.kind, action.amount, action.text);
  const balance = store.balanceOf(customer.id);
  const reply = action.kind === 'credit' ? r.credit(name, action.amount, balance) : r.payment(name, action.amount, balance);
  // Customer confirmation: a ready-to-send WhatsApp/SMS so the customer has the record too.
  const notify = reminderLinks(customer, r.receipt(name, action.kind, action.amount, balance, store.load().shop));
  return { status: 'done', reply, customerId: customer.id, transactionId: tx.id, notify };
}

// Resolves "which customer?" for an action that names one.
function withCustomer(kind, parsed, text, lang) {
  const r = replies(lang);
  const action = { kind, amount: parsed.amount, text };
  if (parsed.nameTokens.length === 0) return { status: 'done', reply: r.noName() };

  const matches = matchCustomers(parsed.nameTokens, store.customers());
  if (matches.length === 1) return apply({ ...action, customerId: matches[0].id }, lang);
  if (matches.length > 1) {
    const first = nameIn(matches[0], lang).split(' ')[0];
    return {
      status: 'pending',
      reply: r.choose(first, matches.map((c) => nameIn(c, lang))),
      pending: { type: 'choose', options: matches.map((c) => c.id), action },
    };
  }
  const spoken = parsed.rawName || parsed.nameTokens[0];
  const newName = displayName(spoken);
  if (kind === 'credit' || kind === 'payment') {
    return { status: 'pending', reply: r.newCustomer(newName), pending: { type: 'new', name: newName, alias: parsed.rawName, action } };
  }
  return { status: 'done', reply: r.notFound(newName) };
}

function resolvePending(text, pending, lang) {
  const r = replies(lang);
  if (pending.type === 'choose') {
    const options = pending.options.map(store.getCustomer).filter(Boolean);
    const picked = pickOption(text, options);
    if (picked) return apply({ ...pending.action, customerId: picked.id }, lang);
    if (yesNo(text) === 'no') return { status: 'done', reply: r.cancelled() };
    const first = nameIn(options[0], lang).split(' ')[0];
    return { status: 'pending', reply: r.choose(first, options.map((c) => nameIn(c, lang))), pending };
  }

  const answer = yesNo(text);
  if (answer === 'no') return { status: 'done', reply: r.cancelled() };
  if (answer !== 'yes') return { status: 'pending', reply: r.yesOrNo(), pending };

  if (pending.type === 'confirm') return apply(pending.action, lang, { confirmed: true });
  if (pending.type === 'new') {
    const customer = store.addCustomer(pending.name, pending.alias);
    return apply({ ...pending.action, customerId: customer.id }, lang);
  }
  return { status: 'done', reply: r.unknown() };
}

// Keeps the name as it was spoken (e.g. "रवि") so it can be saved as an alias.
function rawNameFrom(text, parsed) {
  if (!parsed.nameTokens.length) return null;
  const words = String(text).split(/\s+/);
  const target = parsed.nameTokens[0];
  return words.find((w) => normalize(w).startsWith(target)) || null;
}

async function handle(text, lang = 'hi', pending = null) {
  const r = replies(lang);
  if (!text || !text.trim()) return { status: 'done', reply: r.unknown() };
  if (pending) return resolvePending(text, pending, lang);

  let parsed = parse(text);
  parsed.rawName = rawNameFrom(text, parsed);
  let source = 'rules';

  if (parsed.intent === 'unknown' && llm.enabled()) {
    const ai = await llm.extract(text, store.customers().map((c) => c.name));
    if (ai && ai.intent && ai.intent !== 'unknown') {
      parsed = { ...parsed, intent: ai.intent, amount: ai.amount || parsed.amount, nameTokens: ai.name ? ai.name.toLowerCase().split(/\s+/) : parsed.nameTokens };
      source = 'ai';
    }
  }

  let result;
  switch (parsed.intent) {
    case 'credit':
    case 'payment':
    case 'balance':
    case 'remind':
    case 'limit':
      result = withCustomer(parsed.intent, parsed, text, lang);
      break;
    case 'dues': {
      const list = store.topDues(3).map((d) => `${nameIn(d.customer, lang)} ₹${d.balance}`).join(', ');
      result = { status: 'done', reply: r.dues(list) };
      break;
    }
    case 'summary': {
      const s = store.summary();
      result = { status: 'done', reply: r.summary(s.credit, s.collected, s.total) };
      break;
    }
    case 'undo':
      result = { status: 'done', reply: store.undoLast() ? r.undo() : r.undoNone() };
      break;
    default:
      result = { status: 'done', reply: r.unknown(), heard: text };
  }
  return { ...result, intent: parsed.intent, amount: parsed.amount, source };
}

module.exports = { handle, CONFIRM_ABOVE };
