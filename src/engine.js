// Turns one spoken sentence into a ledger action and a spoken reply.
// Multi-turn steps (pick a customer, confirm a big amount, add a new customer)
// come back as a `pending` object that the browser sends with the next sentence.

const crypto = require('crypto');
const { amountsIn } = require('./numbers');
const safety = require('./safety');
const store = require('./store');
const { parse, matchCustomers, matchQuality, pickOption, yesNo, displayName } = require('./parser');
const { PACKS } = require('./langs');
const { normalize, skeleton } = require('./translit');
const { replies } = require('./replies');
const { GRAMMAR } = require('./lexicon');
const llm = require('./llm');
const phrases = require('./phrases');

const CONFIRM_ABOVE = 10000;

// The customer's name in the script of the chosen language, if we know it.
const SCRIPT_RE = Object.fromEntries(Object.entries(PACKS)
  .filter(([code]) => !code.startsWith('en'))
  .map(([code, p]) => [code, new RegExp(`[${p.meta.scriptRange}]`)]));

function nameIn(customer, lang) {
  const re = SCRIPT_RE[lang];
  const alias = re && (customer.aliases || []).find((a) => re.test(a));
  return alias || customer.name;
}

// Every message a customer receives carries a small tag, so each reminder or
// receipt also tells another shopkeeper about the app.
const TAG = '\n📒 Kirana Khata';

const shortDate = (ts) => new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

// The bill: what is owed, the last few entries, when it is due and how to pay.
function billFor(customer, lang) {
  const r = replies(lang);
  const st = store.statementFor(customer.id);
  const { vpa, phone } = st.pay || {};
  const lines = [
    r.message(nameIn(customer, lang), st.balance, st.shop), '',
    ...st.entries.slice(-5).map((e) => `${shortDate(e.ts)}  ${e.type === 'credit' ? '+' : '−'}₹${e.amount.toLocaleString('en-IN')}`),
    st.due && `📅 ${r.billDue()}: ${shortDate(st.due)}`,
    st.balance > 0 && vpa && `UPI: ${vpa}`,
    st.balance > 0 && phone && `📱 ${phone}`,
  ];
  return { ...reminderLinks(customer, lines.filter((l) => l !== null && l !== false && l !== undefined).join('\n')), amount: st.balance, due: st.due && shortDate(st.due) };
}

function billTargets() {
  const owing = store.customers().filter((c) => store.balanceOf(c.id) > 0);
  const ready = owing.filter((c) => c.phone);
  return { ready, missing: owing.length - ready.length };
}

// "Send the bills" goes to everyone who owes, so it is always confirmed.
function askBills(lang) {
  const r = replies(lang);
  const { ready, missing } = billTargets();
  if (!ready.length) return { status: 'done', reply: r.billsNone() };
  const total = ready.reduce((sum, c) => sum + store.balanceOf(c.id), 0);
  return { status: 'pending', reply: r.billsAsk(ready.length, total, missing), pending: { type: 'bills' } };
}

function sendBills(lang) {
  const r = replies(lang);
  const bills = billTargets().ready.map((c) => ({ customerId: c.id, name: nameIn(c, lang), ...billFor(c, lang) }));
  return { status: 'done', reply: bills.length ? r.billsTap(bills.length) : r.billsNone(), bills };
}

// "Delete Suresh", "Suresh ko delete karo". Entries are changed on the khata
// instead, so sentences about an entry are left alone.
const DELETE_RE = /^(?:please )?(?:delete|remove) (.+)$|^(.+?) (?:ko )?(?:delete|hatao|hata do)(?: karo| kar do)?$/;
const DELETE_WORDS = /^(?:the|customer|acounts?|accounts?|khata|name|naam|details|all|and|of|ka|ki|ke|ko|s|please)$/;
const ENTRY_RE = /\b(?:entry|entri|entries|last|bil|bill|it|that|this)\b/;

// A mobile number as spoken: digits, or one word per digit, with "double"/"triple".
// Keys are normalised the same way speech is ("three" becomes "thre").
const DIGITS = Object.fromEntries(Object.entries({ zero: 0, oh: 0, shunya: 0, sunya: 0, one: 1, ek: 1, two: 2, do: 2, three: 3, tin: 3, teen: 3, four: 4, char: 4, five: 5, panch: 5, paanch: 5, six: 6, che: 6, chhe: 6, chah: 6, seven: 7, sat: 7, saat: 7, eight: 8, ath: 8, aath: 8, nine: 9, nau: 9 }).map(([word, d]) => [normalize(word), d]));
function phoneIn(text) {
  let digits = '';
  let times = 1;
  for (const word of normalize(text).replace(/[^a-z0-9 ]+/g, ' ').split(' ')) {
    if (word === 'double' || word === 'dabal') { times = 2; continue; }
    if (word === 'triple' || word === 'tripal') { times = 3; continue; }
    const d = /^\d+$/.test(word) ? word : DIGITS[word];
    if (d !== undefined) digits += String(d).repeat(times);
    times = 1;
  }
  const phone = digits.replace(/^(?:91|0)(?=\d{10}$)/, '');
  return { digits, phone: /^[6-9]\d{9}$/.test(phone) ? phone : null };
}

const askNewPhone = (name, alias, reply) => ({ status: 'pending', reply, pending: { type: 'newPhone', name, alias } });

// A new customer's number is asked for, then read back before anything is saved.
function newPhone(texts, pending, lang) {
  const r = replies(lang);
  const said = normalize(texts[0]).replace(/[^a-z0-9 ]+/g, ' ').trim();
  const save = (phone) => {
    const customer = store.addCustomer(pending.name, pending.alias);
    if (phone) store.setPhone(customer.id, phone);
    const name = nameIn(customer, lang);
    return { status: 'done', reply: phone ? r.phoneSaved(name, phone) : r.customerAdded(name), customerId: customer.id };
  };
  if (/\b(?:cancel|kansal|radd?|rehne do)\b/.test(said)) return { status: 'done', reply: r.cancelled() };
  if (/\b(?:skip|skipp|later|baad|bad me|no number|nahi hai|nahin hai)\b/.test(said)) return save(null);
  const heard = texts.map(phoneIn).find((x) => x.phone) || phoneIn(texts[0]);
  if (heard.phone) {
    return { status: 'pending', reply: r.phoneAsk(pending.name, heard.phone), pending: { type: 'newPhone', name: pending.name, alias: pending.alias, phone: heard.phone } };
  }
  const answer = !heard.digits && texts.map(yesNo).find(Boolean);
  if (answer === 'yes' && pending.phone) return save(pending.phone);
  if (answer === 'no' && !pending.phone) return { status: 'done', reply: r.cancelled() };
  return askNewPhone(pending.name, pending.alias, r.phoneAgain());
}

function reminderLinks(customer, message) {
  message += TAG;
  const text = encodeURIComponent(message);
  const phone = (customer.phone || '').replace(/\D/g, '');
  // WhatsApp reads a number without its country code as some other country's.
  const full = phone.length === 10 ? `91${phone}` : phone;
  return {
    whatsapp: `https://wa.me/${full}?text=${text}`,
    sms: `sms:${phone}?body=${text}`,
    message,
    phone: full,
  };
}

// Applies a ledger action that has a known customer.
function apply(action, lang, { confirmed = false } = {}) {
  const r = replies(lang);
  const customer = store.getCustomer(action.customerId);
  const name = nameIn(customer, lang);

  if (action.kind === 'balance') {
    return { status: 'done', reply: r.balance(name, store.balanceOf(customer.id)), customerId: customer.id, ...(action.open && { open: true }) };
  }
  if (action.kind === 'delete') {
    if (!confirmed) return ask('confirm', 'delete', action, r.deleteAsk(name, store.balanceOf(customer.id)));
    store.removeCustomer(customer.id);
    return { status: 'done', reply: r.deleted(name) };
  }
  if (action.kind === 'remind') {
    return { status: 'done', reply: r.remind(name), customerId: customer.id, reminder: billFor(customer, lang) };
  }
  if (action.kind === 'phone') {
    if (!confirmed) return ask('confirm', 'phone', action, r.phoneAsk(name, action.phone));
    store.setPhone(customer.id, action.phone);
    return { status: 'done', reply: r.phoneSaved(name, action.phone), customerId: customer.id };
  }
  if (action.settle) {
    const due = store.balanceOf(customer.id);
    if (due <= 0) return { status: 'done', reply: r.balance(name, due), customerId: customer.id };
    // The amount is always what is due now, and always confirmed.
    if (!confirmed || action.amount !== due) return ask('confirm', 'settle', { ...action, amount: due }, r.settleAsk(name, due));
  }
  if (!Number.isSafeInteger(action.amount) || action.amount <= 0 || action.amount > 10000000) {
    return { status: 'done', reply: r.invalidAmount() };
  }
  if (action.kind === 'limit') {
    if (!confirmed && (action.readBack || action.amount > CONFIRM_ABOVE)) {
      return ask('confirm', action.amount > CONFIRM_ABOVE ? 'large' : action.why, action, r.setLimitAsk(name, action.amount));
    }
    store.setLimit(customer.id, action.amount);
    return { status: 'done', reply: r.limitSet(name, action.amount), customerId: customer.id, limit: action.amount };
  }
  // One question covers both checks: a big amount, or udhaar past the customer's limit.
  const original = action.replaces && store.activeEntries().find((t) => t.id === action.replaces);
  if (action.replaces && !original) return { status: 'done', reply: r.entryChanged() };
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
    const question = r.correctionAsk(oldName, original.amount, name, action.amount, after);
    return ask('confirm', 'correction', action, overLimit ? r.join(r.overLimitTag(), question) : question);
  }
  if (action.compound && !confirmed) {
    const { purchase, cash, credit } = action.compound;
    const parts = [duplicate && r.duplicateTag(), overLimit && r.overLimitTag(), r.compoundAsk(name, purchase, cash, credit, after)].filter(Boolean);
    return { ...ask('confirm', 'compound', action, r.join(...parts)), customerId: customer.id };
  }
  if (duplicate && !confirmed) {
    return { ...ask('confirm', 'duplicate', action, r.join(r.recentDuplicate(), r.readBack(name, action.kind, action.amount))), customerId: customer.id };
  }
  if ((overLimit || large || action.readBack) && !confirmed) {
    let reply = overLimit ? r.overLimit(name, after, limit) : large ? r.confirm(name, action.amount) : r.readBack(name, action.kind, action.amount);
    if (action.readBack && (large || overLimit)) {
      const readBack = r.readBack(name, action.kind, action.amount);
      reply = overLimit ? r.join(r.overLimitTag(), readBack) : readBack;
    }
    // A settlement was already confirmed above; this covers the other writes.
    const reason = overLimit ? 'limit' : large ? 'large' : 'readback';
    return { status: 'pending', reply, pending: { type: 'confirm', reason, why: reason === 'readback' ? action.why : reason, action }, customerId: customer.id };
  }
  const tx = store.addTransaction(customer.id, action.kind, action.amount, action.text, action.replaces);
  tx.lang = lang;
  const balance = store.balanceOf(customer.id);
  const reply = original ? r.join(r.correctionSaved(), r.balance(name, balance)) : action.kind === 'credit' ? r.credit(name, action.amount, balance) : r.payment(name, action.amount, balance);
  // Customer confirmation: a ready-to-send WhatsApp/SMS so the customer has the record too.
  const notify = reminderLinks(customer, r.receipt(name, action.kind, action.amount, balance, store.load().shop));
  return { status: 'done', reply, customerId: customer.id, transactionId: tx.id, notify };
}

// A question for the shopkeeper. `why` is shown on screen.
function ask(type, why, action, reply) {
  return { status: 'pending', reply, pending: { type, reason: why, why, action } };
}

// Resolves "which customer?" for an action that names one.
function withCustomer(kind, parsed, text, lang) {
  const r = replies(lang);
  const action = { kind, lang, amount: parsed.amount, text, compound: parsed.compound,
    tracked: parsed.tracked, readBack: Boolean(parsed.fallback || parsed.disagree),
    why: parsed.heardTwoWays ? 'disagree' : 'unsure' };
  if (parsed.phone) action.phone = parsed.phone;
  if (parsed.open) action.open = true;
  if (parsed.settle) Object.assign(action, { settle: true, amount: 0 });
  if (parsed.nameTokens.length === 0) return { status: 'done', reply: r.noName() };

  const matches = matchCustomers(parsed.nameTokens, store.customers());
  if (matches.length === 1) {
    const fuzzy = matchQuality(parsed.nameTokens, matches[0]) === 'fuzzy';
    return apply({ ...action, customerId: matches[0].id, readBack: action.readBack || fuzzy, why: fuzzy ? 'name' : action.why }, lang);
  }
  if (matches.length > 1) {
    // Two different people named in one sentence is not a "which one?" question.
    const spokenNames = new Set(parsed.nameTokens.map(skeleton));
    const named = new Set(matches.map((c) => skeleton(c.name.split(' ')[0])).filter((s) => spokenNames.has(s)));
    if (named.size > 1) return { status: 'done', reply: r.oneAtATime() };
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

// "Ramesh 100 udhaar, Sunita 200 udhaar": several entries in one breath. Each
// part needs its own known customer and amount, or nothing is taken. They are
// always read back together and saved on one yes.
function batchOf(text) {
  // Dictation adds punctuation and openers ("Okay, ..."); neither is an entry.
  const parts = String(text).split(/\s*(?:,(?!\d)|[;।]|\.(?=\s+\D)|\b(?:aur|and)\b|और|మరియు)\s*/i)
    .filter((p) => p.trim() && !/^(?:okay|ok|so|haan|acha+|achha)\W*$/i.test(p.trim()));
  if (parts.length < 2 || parts.length > 5) return null;
  const items = [];
  for (const part of parts) {
    const p = parse(part);
    const who = matchCustomers(p.nameTokens, store.customers());
    const check = p.amount > 0 && safety.inspect(p);
    const negated = p.tokens.some((t) => GRAMMAR.corrections.has(t));
    if (!['credit', 'payment'].includes(p.intent) || !check || check.hold || check.compound || p.refused || negated
      || p.amount > 10000000 || who.length !== 1 || matchQuality(p.nameTokens, who[0]) === 'fuzzy') return null;
    items.push({ customerId: who[0].id, kind: check.goods ? 'credit' : p.intent, amount: p.amount, text: part.trim() });
  }
  return items;
}

function askBatch(items, lang) {
  const r = replies(lang);
  const lines = items.map((i) => {
    const owed = store.balanceOf(i.customerId) + i.amount;
    const tags = [
      i.kind === 'credit' && owed > store.limitOf(store.getCustomer(i.customerId)) ? r.overLimitTag() : '',
      safety.duplicate({ ...i, lang }, store.activeEntries()) ? r.duplicateTag() : '',
    ];
    return [r.batchLine(nameIn(store.getCustomer(i.customerId), lang), i.kind, i.amount), ...tags.map(String)].join(' ').trim();
  });
  return { status: 'pending', reply: r.batchAsk(lines.join('; '), items.length), pending: { type: 'batch', items } };
}

function saveBatch(items, lang) {
  const r = replies(lang);
  if (!items.every((i) => store.getCustomer(i.customerId))) return { status: 'done', reply: r.entryChanged() };
  const saved = items.map((i) => store.addTransaction(i.customerId, i.kind, i.amount, i.text));
  return { status: 'done', reply: r.batchSaved(saved.length), transactionId: saved.at(-1).id, customerId: saved.at(-1).customerId };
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
  if (pending.type === 'bills') return sendBills(lang);
  if (pending.type === 'batch') return saveBatch(pending.items, lang);
  if (pending.action?.customerId && !store.getCustomer(pending.action.customerId)) return { status: 'done', reply: r.entryChanged() };

  if (pending.type === 'confirm') return apply(pending.action, lang, { confirmed: true });
  if (pending.type === 'new') {
    const customer = store.addCustomer(pending.name, pending.alias);
    if (!pending.action) return { status: 'done', reply: r.customerAdded(nameIn(customer, lang)), customerId: customer.id };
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
  const r = replies(lang);
  const repeat = { status: 'done', reply: r.repeatFull() };
  if (/^us(?:a)?(?:ne|ko) /.test(norm)) {
    if (!context.customerId) return repeat;
    const customerId = context.customerId;
    if (/^us(?:a)?ko (?:reminder|rimaindar|yad) /.test(norm)) return apply({ customerId, kind: 'remind' }, lang);
    if (/^us(?:a)?ne kit(?:a)?na diya$/.test(norm)) {
      const payment = store.activeEntries().findLast((t) => t.customerId === customerId && t.type === 'payment');
      const name = nameIn(store.getCustomer(customerId), lang);
      return { status: 'done', customerId, reply: payment ? r.lastPaid(name, payment.amount) : r.noPayment(name) };
    }
    return repeat;
  }

  const move = norm.match(/^gal(?:a)?ti se (.+) bola (.+) (?:pe|par) dalo$/);
  const edit = /^(?:nahin? |no )?.+ (?:nahin?|not) .+ tha$/.test(norm);
  const words = norm.replace(/[.,!]/g, ' ').replace(/ +/g, ' ').trim();
  const fix = /^(?:no )?(?:it was )?(?:rs )?(\d+) (?:rupees )?not (?:rs )?(\d+)(?: rupees)?$/.exec(words);
  const set = /^(?:no )?(?:change|make) (?:it|that) (?:to )?(\d+)(?: rupees)?$/.exec(words);
  if (!move && !edit && !fix && !set) return null;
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
      return { status: 'pending', reply: r.createBeforeMove(name),
        pending: { type: 'new', name, action: next } };
    }
    next.customerId = matches[0].id;
  } else if (fix) {
    if (Number(fix[2]) !== next.amount) return repeat;
    next.amount = Number(fix[1]);
  } else if (set) {
    next.amount = Number(set[1]);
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
  if (pending && !accepts(pending, context)) return { status: 'done', reply: r.expired() };
  const follow = followUp(texts[0], lang, context, pending);
  if (follow) return follow;
  if (pending?.type === 'newPhone') return newPhone(texts, pending, lang);
  if (pending) {
    const answers = texts.map((t) => pending.type === 'choose'
      ? pickOption(t, pending.options.map(store.getCustomer).filter(Boolean))?.id || yesNo(t)
      : yesNo(t)).filter(Boolean);
    // "1", "two" or "pehla" pick a customer; any bigger number is a new entry.
    const limit = pending.type === 'choose' ? 2 : 0;
    if (new Set(answers).size > 1 || texts.some((t) => parse(t).amount > limit)) {
      return { status: 'pending', pending, reply: r.repeatChoice() };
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

  if (parsed.refused) return { status: 'done', reply: r.cancelled(), intent: 'refused' };
  const named = matchCustomers(parsed.nameTokens, store.customers());
  const spoken = normalize(text.replace(/['’]s\b/gi, '')).replace(/[^a-z0-9 ]+/g, ' ').trim().replace(/ +/g, ' ');
  // A command about one known customer, or null if the words name nobody we know.
  const about = (kind, nameTokens, extra) => (nameTokens && matchCustomers(nameTokens, store.customers()).length
    ? { ...withCustomer(kind, { ...parsed, nameTokens, rawName: null, ...extra }, text, lang), intent: extra ? 'open' : kind } : null);
  if (parsed.amount === null) {
    const opening = phrases.openName(spoken);
    if (opening) return about('balance', opening, { open: true }) || { status: 'done', reply: r.notFound(displayName(opening[0])), intent: 'open' };
    const wish = DELETE_RE.exec(spoken);
    const gone = wish && !ENTRY_RE.test(spoken) ? (wish[1] || wish[2]).split(' ').filter((w) => w && !DELETE_WORDS.test(w)) : phrases.nameBefore(spoken, phrases.DELETE_RE, lang);
    const removal = about('delete', gone);
    if (removal) return removal;
    const fresh = parsed.intent === 'add' ? null : phrases.newCustomer(spoken) || phrases.nameBefore(spoken, phrases.ADD_RE, lang);
    if (fresh && !matchCustomers(fresh, store.customers()).length) {
      const name = fresh.map(displayName).join(' ');
      return { ...askNewPhone(name, null, r.newPhone(name)), intent: 'add' };
    }
    if (phrases.wantsAllBills(spoken)) return { ...askBills(lang), intent: 'bills' };
    if (phrases.wantsBill(spoken) && named.length) parsed.intent = 'remind';
    if (phrases.DUES_RE.test(spoken)) parsed.intent = 'dues';
    if (phrases.BALANCE_RE.test(spoken) && named.length) parsed.intent = 'balance';
    if (phrases.SUMMARY_RE.test(spoken) && !named.length) parsed.intent = 'summary';
  } else if (parsed.intent === 'credit' && phrases.GAVE_RE.test(spoken) && !phrases.CREDIT_WORDS.test(spoken)) {
    parsed.intent = 'payment';
    parsed.fallback = true;
  }
  // Changing or removing an old entry is done on that customer's khata, where
  // the shopkeeper can see which one; speech never guesses.
  if (parsed.edit && named.length === 1 && parsed.intent !== 'remind') {
    return { status: 'done', reply: r.editHint(nameIn(named[0], lang)), customerId: named[0].id, open: true, intent: 'edit' };
  }
  if (/^(?:help|madad|sahayam|hel+o|namaste|namaskar(?:am)?|thank you|thanks|dhanyavad|(?:tum )?(?:kya )?(?:kya )?(?:bol|kar) sakte h(?:o|ain)|what can (?:you do|i say))$/.test(parsed.norm)) {
    return { status: 'done', reply: r.help(), intent: 'help' };
  }

  if (WRITES.has(parsed.intent)) {
    if (/[-−]\s*₹?\s*\d/.test(text)) return { status: 'done', reply: r.invalidAmount() };
    const check = safety.inspect(parsed);
    const batch = check.hold && parsed.intent !== 'limit' && batchOf(text);
    if (batch) return { ...askBatch(batch, lang), intent: 'batch' };
    if (check.hold) return { status: 'done', reply: r[check.hold]() };
    if (check.goods) parsed.intent = 'credit';
    if (check.compound) {
      parsed.intent = 'credit';
      parsed.compound = check.compound;
      parsed.amount = check.compound.credit;
    }
    parsed.heardTwoWays = parsed.disagree;
    parsed.disagree ||= check.unsure || /[?]$/.test(text) || /\b(aur|and|or|ya)\b/.test(parsed.norm);
  }
  if (parsed.intent === 'undo' && (named.length || phrases.BILL_RE.test(normalize(text)))) return { status: 'done', reply: r.repeatCommand() };
  if (parsed.intent === 'undo' && (parsed.disagree || texts.some((t) => parse(t).intent !== 'undo'))) return { status: 'done', reply: r.repeatCommand() };
  // "Ramesh ka khata dikhao" is a balance question.
  if (parsed.intent === 'unknown' && /\b(khata|hisab) (dikha|bata)/.test(parsed.norm)) parsed.intent = 'balance';
  // Questions about the whole shop, and a bare name.
  const wholeShop = /\b(?:aaj|aj|total|kul|today|kisne)\b/.test(normalize(text)) && !named.length;
  if (wholeShop && ['balance', 'unknown'].includes(parsed.intent)) parsed.intent = 'summary';
  if (parsed.intent === 'unknown' && named.length && parsed.amount === null && parsed.tokens.length <= 2) parsed.intent = 'balance';
  // "Ramesh ka hisaab batao" asks about one person, not the whole day.
  if (parsed.intent === 'summary' && matchCustomers(parsed.nameTokens, store.customers()).length === 1) parsed.intent = 'balance';
  // "Send the bill" right after talking about someone means their bill.
  if (parsed.intent === 'remind' && !parsed.nameTokens.length && store.getCustomer(context.customerId)) {
    return { ...apply({ customerId: context.customerId, kind: 'remind' }, lang), intent: 'remind' };
  }
  let result;
  switch (parsed.intent) {
    case 'credit':
    case 'payment':
    case 'balance':
    case 'remind':
    case 'limit':
    case 'phone':
      result = withCustomer(parsed.intent, parsed, text, lang);
      break;
    case 'settle':
      result = withCustomer('payment', { ...parsed, settle: true }, text, lang);
      break;
    case 'add': {
      const spoken = rawNameFrom(text, { nameTokens: (parsed.newName || '').split(' ').filter(Boolean) });
      if (!parsed.newName) { result = { status: 'done', reply: r.noName() }; break; }
      const name = parsed.newName.split(' ').map(displayName).join(' ');
      const existing = store.customers().find((c) => normalize(c.name) === parsed.newName);
      result = existing
        ? { status: 'done', reply: r.customerExists(nameIn(existing, lang)), customerId: existing.id }
        : askNewPhone(name, spoken, r.newPhone(name));
      break;
    }
    case 'dues': {
      const list = store.topDues(3).map((d) => `${nameIn(d.customer, lang)} ₹${d.balance}`).join(', ');
      result = { status: 'done', reply: r.dues(list) };
      break;
    }
    case 'summary': {
      const s = store.summary();
      const late = store.customers().map((c) => ({ c, days: store.dueInfo(c.id).lateDays, balance: store.balanceOf(c.id) }))
        .filter((d) => d.days > 0 && d.balance > 0).sort((a, b) => b.days - a.days).slice(0, 3)
        .map(({ c, balance }) => nameIn(c, lang) + ' ₹' + balance);
      const net = s.credit - s.collected;
      const extra = late.length ? r.summaryExtra(net, late.join(', ')) : r.summaryNet(net);
      result = { status: 'done', reply: r.join(r.summary(s.credit, s.collected, s.total), extra) };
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

// Follow-up questions travel with the client, signed, so any server instance
// can accept the answer (Vercel may send it to a fresh one). The signature ties
// the question to this ledger and to when it was asked.
const SECRET = process.env.PENDING_SECRET || 'kirana-khata-demo';

function signature({ sig, ...pending }) {
  return crypto.createHmac('sha256', SECRET).update(store.spaceId() + JSON.stringify(pending)).digest('base64url');
}

function accepts(pending, context) {
  if (typeof pending.sig !== 'string' || pending.sig !== signature(pending)) return false;
  if (!(Date.now() - pending.at < IDLE_MS)) return false;
  // Where this instance remembers more: a question is answered once, and a
  // newer question replaces an older one.
  if (store.load().answered?.includes(pending.sig)) return false;
  return !context.pending || context.pending.sig === pending.sig;
}

function retire(pending) {
  const ledger = store.load();
  ledger.answered = [...(ledger.answered || []), pending.sig].slice(-64);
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
  // Show the shopkeeper the guesses that did not agree.
  if (res.pending?.why === 'disagree' && !res.pending.heard) res.pending.heard = [...new Set([text, ...(options.alts || [])])].slice(0, 3);
  ctx.at = Date.now();
  if (res.customerId) ctx.customerId = res.customerId;
  if (res.transactionId) {
    ctx.transactionId = res.transactionId;
    if (ledger.transactions.at(-1).replaces) ctx.lastCorrection = res.transactionId;
  }
  // An accepted question that moved on (saved, cancelled or re-asked differently) is spent.
  if (options.commandId && pending?.sig && res.pending !== pending && ctx.pending?.sig === pending.sig) delete ctx.pending;
  if (options.commandId && pending?.sig && res.pending !== pending && pending.sig === signature(pending) && Date.now() - pending.at < IDLE_MS) retire(pending);
  if (res.pending) {
    if (res.pending !== pending) {
      if (options.commandId) res.pending.turn = options.commandId;
      res.pending.at = Date.now();
      // Signed in the exact shape the client will send back.
      res.pending = JSON.parse(JSON.stringify(res.pending));
      res.pending.sig = signature(res.pending);
    }
    ctx.pending = structuredClone(res.pending);
  } else if (options.commandId || res.transactionId || res.limit || !pending) delete ctx.pending;
  if (res.transactionId || res.status === 'pending' || options.commandId) store.save();
  if (res.reply && typeof res.reply === 'object') {
    res.say = res.reply.key ? { key: res.reply.key, args: res.reply.args } : null;
    res.reply = String(res.reply);
  }
  return res;
}

module.exports = { handle, CONFIRM_ABOVE, bestReading };
