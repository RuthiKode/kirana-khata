// Turns one spoken sentence into a ledger action and a spoken reply.
// Multi-turn steps (pick a customer, confirm a big amount, add a new customer)
// come back as a `pending` object that the browser sends with the next sentence.

const { amountsIn } = require('./numbers');
const safety = require('./safety');
const store = require('./store');
const { parse, matchCustomers, matchQuality, pickOption, yesNo, displayName } = require('./parser');
const { PACKS } = require('./langs');
const { normalize } = require('./translit');
const { replies } = require('./replies');
const llm = require('./llm');

const CONFIRM_ABOVE = 10000;

// The customer's name in the script of the chosen language, if we know it.
const SCRIPT_RE = Object.fromEntries(Object.entries(PACKS)
  .filter(([code]) => code !== 'en')
  .map(([code, p]) => [code, new RegExp(`[${p.meta.scriptRange}]`)]));

function nameIn(customer, lang) {
  const re = SCRIPT_RE[lang];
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
  if (!Number.isSafeInteger(action.amount) || action.amount <= 0 || action.amount > 10000000) {
    return { status: 'done', reply: 'Please repeat a valid whole rupee amount.' };
  }
  if (action.kind === 'limit') {
    if (!confirmed && (action.readBack || action.amount > CONFIRM_ABOVE)) {
      return { status: 'pending', reply: 'Set ' + name + ' limit to ₹' + action.amount + '?', pending: { type: 'confirm', action } };
    }
    store.setLimit(customer.id, action.amount);
    return { status: 'done', reply: r.limitSet(name, action.amount), customerId: customer.id, limit: action.amount };
  }
  // One question covers both checks: a big amount, or udhaar past the customer's limit.
  const original = action.replaces && store.activeEntries().find((t) => t.id === action.replaces);
  if (action.replaces && !original) return { status: 'done', reply: 'That entry has changed. Please start again.' };
  const previous = original && original.customerId === customer.id ? original.amount : 0;
  const after = store.balanceOf(customer.id) + (action.kind === 'credit' ? 1 : -1) * (action.amount - previous);
  const limit = store.limitOf(customer);
  const overLimit = action.kind === 'credit' && after > limit;
  // An entry the app is not sure it heard right is read back first ("Ramesh,
  // ₹250 udhaar. Add it?"), so a wrong entry is never saved silently.
  const large = action.amount > CONFIRM_ABOVE;
  const duplicate = safety.duplicate(action, store.activeEntries());
  if (original && !confirmed) {
    const oldName = nameIn(store.getCustomer(original.customerId), lang);
    return { status: 'pending', pending: { type: 'confirm', reason: 'correction', action },
      reply: (overLimit ? 'Over limit. ' : '') + 'Change ' + original.type + ' from ' + oldName + ' ₹' + original.amount
        + ' to ' + name + ' ₹' + action.amount + '? New balance ₹' + after + '.' };
  }
  if (action.compound && !confirmed) {
    const { purchase, cash, credit } = action.compound;
    const warning = (duplicate ? 'Possible duplicate. ' : '') + (overLimit ? 'Over limit. ' : '');
    return { status: 'pending', customerId: customer.id, pending: { type: 'confirm', reason: 'compound', action },
      reply: warning + name + ': purchase ₹' + purchase + ' minus cash ₹' + cash + '. Add ₹' + credit + ' credit, total ₹' + after + '?' };
  }
  if (duplicate && !confirmed) {
    return { status: 'pending', reply: 'Recent entry for the same amount. ' + r.readBack(name, action.kind, action.amount),
      pending: { type: 'confirm', reason: 'duplicate', action }, customerId: customer.id };
  }
  if ((overLimit || large || action.readBack) && !confirmed) {
    let reply = overLimit ? r.overLimit(name, after, limit) : large ? r.confirm(name, action.amount) : r.readBack(name, action.kind, action.amount);
    if (action.readBack && (large || overLimit)) reply = (overLimit ? 'Over limit. ' : '') + r.readBack(name, action.kind, action.amount);
    const reason = overLimit ? 'limit' : large ? 'large' : 'readback';
    return { status: 'pending', reply, pending: { type: 'confirm', reason, action }, customerId: customer.id };
  }
  const tx = store.addTransaction(customer.id, action.kind, action.amount, action.text, action.replaces);
  tx.lang = lang;
  const balance = store.balanceOf(customer.id);
  const reply = original ? 'Correction saved. ' + r.balance(name, balance) : action.kind === 'credit' ? r.credit(name, action.amount, balance) : r.payment(name, action.amount, balance);
  // Customer confirmation: a ready-to-send WhatsApp/SMS so the customer has the record too.
  const notify = reminderLinks(customer, r.receipt(name, action.kind, action.amount, balance, store.load().shop));
  return { status: 'done', reply, customerId: customer.id, transactionId: tx.id, notify };
}

// Resolves "which customer?" for an action that names one.
function withCustomer(kind, parsed, text, lang) {
  const r = replies(lang);
  const action = { kind, lang, amount: parsed.amount, text, compound: parsed.compound,
    tracked: parsed.tracked, readBack: Boolean(parsed.fallback || parsed.disagree) };
  if (parsed.nameTokens.length === 0) return { status: 'done', reply: r.noName() };

  const matches = matchCustomers(parsed.nameTokens, store.customers());
  if (matches.length === 1) {
    const unsure = action.readBack || matchQuality(parsed.nameTokens, matches[0]) === 'fuzzy';
    return apply({ ...action, customerId: matches[0].id, readBack: unsure }, lang);
  }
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

const WRITES = new Set(['credit', 'payment', 'limit']);

// How complete a reading of one speech guess is. The browser's first guess
// wins ties, so extra guesses only help when the first one is worse.
function completeness(p, customers) {
  let score = 0;
  if (p.intent !== 'unknown') score += 3;
  if (WRITES.has(p.intent)) {
    if (p.amount) score += 2;
    if (!p.fallback) score += 2;
  }
  const matches = p.nameTokens.length ? matchCustomers(p.nameTokens, customers) : [];
  if (matches.length === 1) score += 2;
  else if (matches.length > 1) score += 1;
  return score;
}

// Picks the best reading among the browser's guesses ("alternatives").
function bestReading(texts) {
  const customers = store.customers();
  const readings = texts.map((t) => ({ text: t, parsed: parse(t) }));
  let best = readings[0];
  let bestScore = completeness(best.parsed, customers);
  for (const r of readings.slice(1)) {
    const s = completeness(r.parsed, customers);
    if (s > bestScore) { best = r; bestScore = s; }
  }
  const p = best.parsed;
  p.disagree = readings.some((r) => r !== best && safety.conflicts(p, r.parsed, customers));
  return best;
}

const IDLE_MS = 2 * 60 * 1000;

// Narrow follow-ups only. Never interpret a bare amount as an edit.
function followUp(text, lang, context, pending) {
  const norm = normalize(text).replace(/\?/g, '').trim();
  const repeat = { status: 'done', reply: 'Please repeat the full entry with the customer name.' };
  if (/^us(?:a)?(?:ne|ko) /.test(norm)) {
    if (!context.customerId) return repeat;
    const customerId = context.customerId;
    if (/^us(?:a)?ko (?:reminder|rimaindar|yad) /.test(norm)) return apply({ customerId, kind: 'remind' }, lang);
    if (/^us(?:a)?ne kit(?:a)?na diya$/.test(norm)) {
      const payment = store.activeEntries().findLast((t) => t.customerId === customerId && t.type === 'payment');
      const name = nameIn(store.getCustomer(customerId), lang);
      return { status: 'done', customerId, reply: payment ? name + ' last paid ₹' + payment.amount + '.' : 'No payment recorded for ' + name + '.' };
    }
    return repeat;
  }

  const move = norm.match(/^gal(?:a)?ti se (.+) bola (.+) (?:pe|par) dalo$/);
  const edit = /^(?:nahin? |no )?.+ (?:nahin?|not) .+ tha$/.test(norm);
  if (!move && !edit) return null;
  const tx = store.activeEntries().at(-1);
  const action = pending?.type === 'confirm' ? pending.action : null;
  if (pending && (!action || action.compound || action.replaces)) return repeat;
  if (!action && (!tx || tx.id !== context.transactionId || tx.customerId !== context.customerId)) return repeat;
  const next = action ? { ...action, readBack: true } :
    { customerId: tx.customerId, kind: tx.type, amount: tx.amount, replaces: tx.id, text };
  if (move) {
    const old = matchCustomers(parse(move[1]).nameTokens, store.customers());
    const matches = matchCustomers(parse(move[2]).nameTokens, store.customers());
    if (old.length !== 1 || old[0].id !== next.customerId || matches.length > 1) return repeat;
    if (!matches.length) {
      if (!/^[a-z]{2,30}$/.test(move[2])) return repeat;
      const name = displayName(move[2]);
      return { status: 'pending', reply: 'Create ' + name + ' before moving this entry?',
        pending: { type: 'new', name, action: next } };
    }
    next.customerId = matches[0].id;
  } else {
    const { groups } = amountsIn(norm.split(' '));
    if (groups.length !== 2 || groups[0].amount !== next.amount) return repeat;
    next.amount = groups[1].amount;
  }
  return apply(next, lang);
}

async function understand(text, lang = 'en', pending = null, { alts = [], commandId } = {}) {
  const r = replies(lang);
  const texts = [...new Set([text, ...alts].map((t) => String(t || '').trim()).filter(Boolean))].slice(0, 5);
  if (!texts.length) return { status: 'done', reply: r.unknown() };
  const context = store.load().context || {};
  if (pending && (!context.pending || JSON.stringify(pending) !== JSON.stringify(context.pending))) {
    return { status: 'done', reply: 'Question expired. Please repeat the entry.' };
  }
  const follow = followUp(texts[0], lang, context, pending);
  if (follow) return follow;
  if (pending) {
    const answers = texts.map((t) => pending.type === 'choose'
      ? pickOption(t, pending.options.map(store.getCustomer).filter(Boolean))?.id || yesNo(t)
      : yesNo(t)).filter(Boolean);
    if (new Set(answers).size > 1 || texts.some((t) => parse(t).amount)) {
      return { status: 'pending', pending, reply: 'Please repeat just your choice.' };
    }
    // Use the first guess that answers the question; otherwise ask again.
    for (const t of texts) {
      const res = resolvePending(t, pending, lang);
      if (!(res.status === 'pending' && res.pending === pending)) return res;
    }
    return resolvePending(texts[0], pending, lang);
  }

  const chosen = bestReading(texts);
  text = chosen.text;
  let parsed = chosen.parsed;
  parsed.tracked = Boolean(commandId);
  parsed.rawName = rawNameFrom(text, parsed);
  let source = 'rules';

  if (/^dukan band(?: karo)?$/.test(parsed.norm)) parsed.intent = 'summary';
  if (parsed.intent === 'unknown' && llm.enabled()) {
    const ai = await llm.extract(text, store.customers().map((c) => c.name));
    if (ai && ai.intent && ai.intent !== 'unknown' && ai.intent !== 'undo' && !WRITES.has(ai.intent)) {
      parsed = { ...parsed, intent: ai.intent, nameTokens: ai.name ? ai.name.toLowerCase().split(/\s+/) : parsed.nameTokens, source: 'ai' };
      source = 'ai';
    }
  }

  if (WRITES.has(parsed.intent)) {
    if (/[-−]\s*₹?\s*\d/.test(text)) return { status: 'done', reply: 'Please repeat a positive amount.' };
    const check = safety.inspect(parsed);
    if (check.hold) return { status: 'done', reply: check.hold };
    if (check.compound) {
      parsed.intent = 'credit';
      parsed.compound = check.compound;
      parsed.amount = check.compound.credit;
    }
    parsed.disagree ||= check.unsure || /[?]$/.test(text) || /\b(aur|and|or|ya)\b/.test(parsed.norm);
  }
  if (parsed.intent === 'undo' && (parsed.disagree || texts.some((t) => parse(t).intent !== 'undo'))) return { status: 'done', reply: 'Please repeat your command.' };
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
      const late = store.customers().map((c) => ({ c, days: store.overdueDays(c.id), balance: store.balanceOf(c.id) }))
        .filter((d) => d.days >= 15 && d.balance > 0).sort((a, b) => b.days - a.days).slice(0, 3)
        .map(({ c, balance }) => nameIn(c, lang) + ' ₹' + balance);
      const net = s.credit - s.collected;
      const extra = lang === 'hi' ? ' शुद्ध बदलाव ₹' + net + '। 15 दिन से बकाया: ' + (late.join(', ') || 'कोई नहीं')
        : ' Net change ₹' + net + '. Overdue 15+ days: ' + (late.join(', ') || 'none');
      result = { status: 'done', reply: r.summary(s.credit, s.collected, s.total) + extra };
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

// Plain-text reply out; which template made it rides along as `say` so the
// server can render the same reply in English for the bilingual screen.
function handle(text, lang, pending, options = {}) {
  // The existing HTTP route forwards only pending and alts. Carry the ID
  // alongside a question, including when the first turn has no question.
  const commandId = pending?.commandId || options.commandId;
  if (commandId && (typeof commandId !== 'string' || !/^[\w-]{1,100}$/.test(commandId))) {
    return { status: 'done', reply: 'Invalid command ID.' };
  }
  const question = pending?.commandId ? pending.question : pending;
  return store.runCommand(commandId, () => respond(text, lang, question, { ...options, commandId }));
}

async function respond(text, lang, pending, options) {
  const ledger = store.load();
  if (!ledger.context || Date.now() - ledger.context.at > IDLE_MS) ledger.context = {};
  const ctx = ledger.context;
  const res = await understand(text, lang, pending, options);
  ctx.at = Date.now();
  if (res.customerId) ctx.customerId = res.customerId;
  if (res.transactionId) {
    ctx.transactionId = res.transactionId;
    if (ledger.transactions.at(-1).replaces) ctx.lastCorrection = res.transactionId;
  }
  if (res.pending) {
    if (options.commandId && res.pending !== pending) res.pending.turn = options.commandId;
    ctx.pending = structuredClone(res.pending);
  } else if (options.commandId || res.transactionId || res.limit || !pending) delete ctx.pending;
  if (res.reply && typeof res.reply === 'object') {
    res.say = res.reply.key ? { key: res.reply.key, args: res.reply.args } : null;
    res.reply = String(res.reply);
  }
  return res;
}

module.exports = { handle, CONFIRM_ABOVE, bestReading };
