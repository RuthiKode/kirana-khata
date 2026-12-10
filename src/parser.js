// Rule-based understanding of what the shopkeeper said. Works with no API key.
// Input: the raw transcript (any script). Output: { intent, amount, tokens }.
// Intents: credit, payment, balance, dues, remind, summary, undo, limit, unknown.

const { normalize, skeleton } = require('./translit');
const { parseAmount, isNumberWord } = require('./numbers');

// Stems are matched against normalized Latin text, so one list covers
// "udhaar", "उधार" and English. Short words use word boundaries.
const KEYWORDS = {
  limit: [/\blimit/, /\bhadd\b/, /\bparimiti\b/, /\bvarampu\b/, /\bmaryada\b/],
  undo: [/\bundo\b/, /\bvapas kar/, /\bvapas\b/, /\bgalat\b/, /\bhata\b/, /\bhatao\b/, /\bmita/, /\bvenaki\b/, /\bvenak/, /\bcancel last\b/, /\bdelete last\b/, /\bmuche\b/, /\bnik/],
  summary: [/\bhisab/, /\bhishob/, /\bsummary\b/, /\baaj ka\b/, /\baj ka\b/, /\btoday\b/, /\bleka\b/, /\biroju\b/, /\bkanaku\b/, /\binru\b/, /\bajker\b/, /\bajcha\b/],
  remind: [/\byad\b/, /\byaad\b/, /\bremind/, /\bgurtu/, /\bninaiv/, /\bathvan/, /\bmone kor/, /\bmessage\b/],
  dues: [/\bkis\b/, /\bkise\b/, /\bkiske\b/, /\bkaun\b/, /\bkon\b/, /\bvho\b/, /\bevaru\b/, /\bevari/, /\byar\b/, /\bkar kach/, /\bsabse\b/, /\blist\b/, /\bdues\b/, /\bpending\b/],
  balance: [/\bkitna\b/, /\bkitne\b/, /\bkiti\b/, /\benta\b/, /\bentha\b/, /\bevalavu\b/, /\bkat\b/, /\bkato\b/, /\bkoto\b/, /\bhov much\b/, /\bbalance\b/, /\bbaki\b/, /\bbakaya\b/, /\bpaki\b/],
  credit: [/udhar/, /udhaar/, /\blie\b/, /\bliye\b/, /\bliya\b/, /\ble gay/, /\bliy/, /\bcredit\b/, /\btook\b/, /\btake\b/, /\blikh/, /\badd\b/, /\bapu\b/, /\baruvu\b/, /tisuk/, /tisku/, /\bkatan\b/, /\bkadan\b/, /vang/, /\bdhar\b/, /\bnil\b/, /\bnilo\b/, /niyech/, /\bghet/, /\bnela\b/],
  payment: [/\bdie\b/, /\bdiye\b/, /\bdiya\b/, /\bdile\b/, /\bdila\b/, /\bdil\b/, /\bdilo\b/, /diyech/, /diech/, /\bjama\b/, /\bpaid\b/, /\bpay/, /\bgave\b/, /\bgive\b/, /ichad/, /ichin/, /\bichar/, /\breceiv/, /\bgot\b/, /\bkatad/, /\bkatin/, /chelin/, /kotut/, /kodut/, /chelut/, /selut/, /\bchuka/, /\bmile\b/, /\bmila\b/, /\bshodh/, /\breturn/],
};

const YES = /\b(han|ha|haa|haan|yes|yeah|ok|okay|thik|thek|ho|hoy|avunu|avnu|sari|am|aam|amam|hya|hyan|pakka|paka|confirm|kar do|karo)\b/;
const NO = /\b(na|nahi|nahin|no|nako|naka|vadu|vadhu|vendam|venda|cancel|rad|radd|mat)\b/;
const FIRST = /\b(pehla|pahla|first|modati|modhati|mudal|prothom|pahila|1|ek|one|okati)\b/;
const SECOND = /\b(dusra|dusara|second|rendava|irandam|dvitiyo|dusre|2|do|two|rendu)\b/;

// Words that are never a customer's name.
const STOPWORDS = new Set(`
  ne ko ka ki ke se ji jee he hai hain ab tak aur bhi to tha the ek rupaye rupay rupe rupee rupees rs ru paise paisa
  sir bhai didi anna garu garu gari aka kar karo kardo kiya kiye likh likho likhna dena lena le de diya
  kitna kitne kiti enta entha kato koto how much does owe balance baki bakaya paki is this hafte haphte veek
  took take credit paid pay gave give from to of on the a an add udhar udhaar apu nundi nunchi ki ku ke tho
  mila mile jama vapas aaj aj today summary hisab yad yaad remind reminder message please plz bolo batao
  mere mera meri unka uska uske kilo kg chaval chaval atta dal tel sugar chini sabun doodh dudh packet
  undi unna unnadi ivali ivalsi iche ichadu ichindi tisukunadu tisukunaru chepandi cheppu evaru evari
  ahe ahet kadun dile ghetle kiti la na ni nahi kom beshi ache achhe dilo nilo nil koto amar tomar
  enaku avaruku kodutar vanginar irukku iruku evalavu taka tk takar
`.trim().split(/\s+/).map(normalize));

// Endings glued to names in Telugu, Hindi, Marathi and Tamil ("rameshki", "rameshla").
const SUFFIXES = ['garu', 'gari', 'kadun', 'nunchi', 'nundi', 'ukku', 'kku', 'idam', 'ne', 'ko', 'ka', 'ki', 'ke', 'ku', 'la', 'ni', 'ji', 'ke', 'er', 'ke', 'se', 'chi', 'che', 'cha'];

const ALL_KEYWORDS = Object.values(KEYWORDS).flat();

function hasAny(text, patterns) {
  return patterns.some((p) => p.test(text));
}

function stripSuffixes(token) {
  for (const s of SUFFIXES) {
    if (token.length > s.length + 2 && token.endsWith(s)) return token.slice(0, -s.length);
  }
  return token;
}

function parse(text) {
  const norm = normalize(text);
  const tokens = norm.replace(/\?/g, ' ').split(' ').filter(Boolean);
  const amount = parseAmount(tokens);
  const isQuestion = /\?/.test(text) || hasAny(norm, KEYWORDS.balance);

  let intent = 'unknown';
  if (amount && hasAny(norm, KEYWORDS.limit)) intent = 'limit';
  else if (hasAny(norm, KEYWORDS.undo) && !amount) intent = 'undo';
  else if (hasAny(norm, KEYWORDS.summary) && !amount) intent = 'summary';
  else if (hasAny(norm, KEYWORDS.remind) && !amount) intent = 'remind';
  else if (amount && hasAny(norm, KEYWORDS.credit)) intent = 'credit';
  else if (amount && hasAny(norm, KEYWORDS.payment)) intent = 'payment';
  else if (amount) intent = 'credit';
  else if (hasAny(norm, KEYWORDS.dues)) intent = 'dues';
  else if (isQuestion) intent = 'balance';

  // Each word is tried with a case ending removed ("rameshki" -> "ramesh") and
  // as spoken, so a name that merely ends like a suffix ("Abdulla") still matches.
  const nameTokens = [...new Set(tokens
    .filter((t) => !isNumberWord(t) && t.length >= 2)
    .flatMap((t) => [stripSuffixes(t), t])
    .filter((t) => !STOPWORDS.has(t) && !ALL_KEYWORDS.some((re) => re.test(t)) && skeleton(t).length >= 2))];

  return { intent, amount, norm, tokens, nameTokens };
}

function levenshtein(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

function partsOf(customer) {
  const names = [customer.name, ...(customer.aliases || [])];
  const parts = new Set();
  for (const n of names) for (const p of String(n).split(/\s+/)) {
    const sk = skeleton(p);
    if (sk.length >= 2) parts.add(sk);
  }
  return [...parts];
}

// Exact, one letter off, or the name with a case ending glued on
// ("रमेशने" -> "rameshane", "রমেশের" -> "ramesher" still match "Ramesh").
function similar(token, part) {
  if (token === part) return true;
  if (part.length >= 3 && token.startsWith(part) && token.length - part.length <= 3) return true;
  const a = token;
  const b = part;
  return Math.min(a.length, b.length) >= 4 && levenshtein(a, b) <= 1;
}

// Finds which customers the spoken words point to. More matching name parts wins,
// so "Ramesh Singh" beats "Ramesh Kumar" but plain "Ramesh" matches both.
function matchCustomers(nameTokens, customers) {
  const tokenSkeletons = nameTokens.map(skeleton);
  let best = [];
  let bestScore = 0;
  for (const c of customers) {
    const parts = partsOf(c);
    const score = parts.filter((p) => tokenSkeletons.some((t) => similar(t, p))).length;
    if (score > bestScore) { best = [c]; bestScore = score; }
    else if (score === bestScore && score > 0) best.push(c);
  }
  return best;
}

function pickOption(text, options) {
  const norm = normalize(text);
  const named = matchCustomers(parse(text).nameTokens, options);
  if (named.length === 1) return named[0];
  if (FIRST.test(norm)) return options[0];
  if (SECOND.test(norm)) return options[1] || null;
  return null;
}

function yesNo(text) {
  const norm = normalize(text);
  if (NO.test(norm)) return 'no';
  if (YES.test(norm)) return 'yes';
  return null;
}

function displayName(token) {
  const t = normalize(token);
  return t ? t[0].toUpperCase() + t.slice(1) : token;
}

module.exports = { parse, matchCustomers, pickOption, yesNo, displayName, levenshtein };
