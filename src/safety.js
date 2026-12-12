// Only explicit, unambiguous readings may bypass a read-back.
const { amountsIn } = require('./numbers');
const { KEYWORDS } = require('./lexicon');
const { matchCustomers } = require('./parser');

function inspect(parsed) {
  const { tokens, groups } = amountsIn(parsed.tokens);
  if (groups.length === 2) {
    const [purchase, cash] = groups;
    const middle = tokens.slice(purchase.end + 1, cash.start).join(' ');
    const tail = tokens.slice(cash.end + 1).join(' ');
    const goods = /^(?:ka )?saman (?:diya|diye|die)(?: us(?:a)?ne)?$/.test(middle);
    const paid = /^(?:cash|kaish) (?:diye|die|diya|mile)(?: baki udhar)?$/.test(tail);
    if (goods && paid && !parsed.fallback && purchase.amount > cash.amount && cash.amount > 0
      && Number.isSafeInteger(purchase.amount) && purchase.amount <= 10000000) {
      return { compound: { purchase: purchase.amount, cash: cash.amount, credit: purchase.amount - cash.amount } };
    }
  }
  if (groups.length > 1) {
    return { hold: /\bsaman (diya|diye|die)\b/.test(parsed.norm) ? 'holdGoods' : 'oneAtATime' };
  }
  // "500 ka saman diya": goods handed over is udhaar, although "diya" alone
  // sounds like a payment. Read it back; if cash is mentioned too, ask again.
  if (/\bsaman (diya|diye|die)\b/.test(parsed.norm)) {
    return /\b(cash|kaish|nakad|paid)\b/.test(parsed.norm) ? { hold: 'holdGoods' } : { goods: true, unsure: true };
  }
  const has = (key) => KEYWORDS[key].some((re) => re.test(parsed.norm));
  return { unsure: has('credit') && has('payment') };
}

function conflicts(best, other, customers) {
  const ids = (p) => matchCustomers(p.nameTokens, customers).map((c) => c.id).join(',');
  if (other.intent === 'unknown') return Boolean(ids(other) && ids(best) !== ids(other));
  const check = inspect(other);
  return JSON.stringify(inspect(best).compound) !== JSON.stringify(check.compound)
    || best.intent !== other.intent || best.amount !== other.amount || ids(best) !== ids(other)
    || Boolean(check.hold || check.unsure);
}

function duplicate(action, transactions) {
  return transactions.some((t) => t.customerId === action.customerId && t.amount === action.amount
    && (action.tracked || t.lang === action.lang || t.text === action.text) && Date.now() - t.ts < 30000);
}

module.exports = { inspect, conflicts, duplicate };
