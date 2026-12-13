// How people actually say things, in each language's romanised form (what
// normalize() produces). Only commands that ask before they change anything,
// or change nothing, are widened here.

const ADD_RE = /(?: (?:ko|ni|na|nu|nun))? (?:ad|yad|at|ayad|aid|d|jod|jodo|jod lo|umeri)(?: (?:karo|kar|chey|cheyi|panu|madu|lo|de|do))$/;
const DELETE_RE = /(?: (?:ko|ni|na|nu|nun))? (?:(?:delete|dilit|delit|tilit|telit|dilir|hata|hatao|kadhun|kadhi|mita|khodun|bad|kami|kt)(?: (?:karo|kar|chey|cheyi|panu|madu|tak|nakh|de|do|dao))?|tisey|etututu|tegeduhaku|olivak)$/;
// The case ending a new name picks up: "Sureshala ad kar" adds Suresh.
const ENDING = { mr: /a?la$/, bn: /a?ke$/, gu: /a?ne$/, ml: /ine$/ };
const ENTRY_RE = /\b(?:entry|entri|entries|last|bil|it|that|this)\b/;

const OPEN_RE = /\b(?:open|opan|khol\w*|ughad|teru\w*|show|chupinchu|dakhav|katu|dekhao|torisu|kanik|batav|vikha)\b/;
const ACCOUNT_RE = /\b(?:acount|account|akaunt|akavunt|khata\w*|khatan|khatun|khate|hisab|hishob|hiseb|leka|kanaku|kanak|ledger)\b/;
const OPEN_WORDS = /^(?:open|opan|khol\w*|ughad|teru\w*|show|chupinchu|dakhav|katu|dekhao|torisu|kanik|batav|vikha|acounts?|accounts?|akaunt|akavunt|khata\w*|khatan|khatun|khate|hisab|hishob|hiseb|leka|kanaku|kanak|ledger|the|my|of|for|please|na|ni|nu|da|chey|panu|madu|karo|kar|do|de|ka|ki|ke|s)$/;

const BILL_RE = /\b(?:bil|bils|bills|bilu|bilulu|bilan|pil|pilu|pilum|bilun|statements?)\b/;
const PLURAL_RE = /\b(?:bils|bills|bilulu|bilan|statements)\b/;
const ALL_RE = /\b(?:al|all|sab|sabh|sabko|sabako|sabka|sabaka|sabhi|sabke|sabake|everyone|everybody|andariki|andarikee|sagalyana|sagalyanchi|sarvana|elarukum|elorukum|sabaike|sobaike|sabaiko|elarigu|elavarkun|elavarkum|elarkun|badhane|badhanne|sarian|saran|sare|sara|saare|ela|elaa|badha)\b/;
const SEND_RE = /bhej|\bsend\b|pamp|panpu|panpinchu|pathav|pathao|pathiye|anupu|anupitu|kalis|kalsu|ayak|\bvit\b|mokal|\bghl\b|ayach|vatsap|watsap|whatsap/;

const DUES_RE = /\b(?:(?:sagalyat|sarvat) jast|udhari (?:jast|vadhare)|sabatheke beshi|rompa katan|eravun katan)\b/;
const BALANCE_RE = /\b(?:evlo|yevlo|evalavu)\b.*\btar[au]|\bkitana nikalata\b/;
// "Ramesh 100 de gaya": he gave it to me. Read back as a payment, never saved unasked.
const GAVE_RE = /\b(?:de gaya|de gayi|de gia|de gya|diye gaya|diya gaya|api gayo|api gai|icheshadu|icheshindi|ichesadu|kateshadu|kutututan|kututan|katititan)\b/;
const CREDIT_WORDS = /\b(?:udhar|udari|appu|kadan|baki|credit|karj)\b/;

const SUMMARY_RE = /\b(?:evlo achu|eshtaytu|etrayayi|ketalun thayun)\b/;
// "New customer Suresh", however the verb is said.
const NEW_RE = /\b(?:naya|nya|navin|nvin|navo|navan|nvan|putu|putiya|natun|hosa|kota|kotha)\b/;
const PERSON_RE = /\b(?:grahak|girhaik|gahak|giraki|kastamar|kasramar|customer)\b/;
const ADD_WORDS = /^(?:ani|tak|nakh|pa|de|do|chertuko|sertuko|dhokao|sersu|cherk|bana|banao|karo|kar|petu|petandi|add|ad)$/;
const LINKS = /^(?:ka|ke|ki|ko|nam|nav|na|ni|nu|nun|nan|da|de)$/;

function newCustomer(spoken) {
  if (!NEW_RE.test(spoken) || !PERSON_RE.test(spoken)) return null;
  const words = spoken.split(' ').filter((w) => w && !NEW_RE.test(w) && !PERSON_RE.test(w) && !ADD_WORDS.test(w));
  return words.length && words.length <= 2 ? words : null;
}

// The name in "open ...", or null.
function openName(spoken) {
  if (!OPEN_RE.test(spoken) || !ACCOUNT_RE.test(spoken)) return null;
  const words = spoken.split(' ').filter((w) => w && !OPEN_WORDS.test(w));
  return words.length ? words : null;
}

// Words before the verb, for "Suresh ni add chey" and "Ramesh ko hata do".
function nameBefore(spoken, re, lang) {
  if (!re.test(spoken) || ENTRY_RE.test(spoken)) return null;
  const words = spoken.replace(re, '').split(' ').filter((w) => w && !LINKS.test(w));
  if (!words.length || words.length > 3) return null;
  const ending = ENDING[lang];
  if (ending) words[words.length - 1] = words.at(-1).replace(ending, '') || words.at(-1);
  return words;
}

// "Send Ramesh the bill", however it is said; who is named decides whose.
const wantsBill = (spoken) => BILL_RE.test(spoken) && SEND_RE.test(spoken);
const wantsAllBills = (spoken) => BILL_RE.test(spoken) && (PLURAL_RE.test(spoken) || ALL_RE.test(spoken)) && SEND_RE.test(spoken);

module.exports = { wantsBill, SUMMARY_RE, BILL_RE, newCustomer, ADD_RE, DELETE_RE, DUES_RE, BALANCE_RE, GAVE_RE, CREDIT_WORDS, openName, nameBefore, wantsAllBills };
