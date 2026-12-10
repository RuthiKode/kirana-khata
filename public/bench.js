// Voice test recorder: shows a situation card, lets a real person say it in their
// own words, and keeps the browser's transcript with the expected answer.
// The output is a .jsonl file that `npm run bench` scores.

const SPEECH = { hi: 'hi-IN', te: 'te-IN', mr: 'mr-IN', ta: 'ta-IN', bn: 'bn-IN', kn: 'kn-IN', ml: 'ml-IN', gu: 'gu-IN', pa: 'pa-IN', en: 'en-IN' };

// The demo customers (ids match data/seed.json), with their names in each script.
const PEOPLE = [
  { id: 'c1', name: { en: 'Ramesh', hi: 'रमेश', mr: 'रमेश', te: 'రమేష్', ta: 'ரமேஷ்', bn: 'রমেশ', kn: 'ರಮೇಶ್', ml: 'രമേഷ്', gu: 'રમેશ', pa: 'ਰਮੇਸ਼' } },
  { id: 'c2', name: { en: 'Sunita', hi: 'सुनीता', mr: 'सुनीता', te: 'సునీత', ta: 'சுனிதா', bn: 'সুনীতা', kn: 'ಸುನೀತಾ', ml: 'സുനിത', gu: 'સુનીતા', pa: 'ਸੁਨੀਤਾ' } },
  { id: 'c3', name: { en: 'Abdul', hi: 'अब्दुल', mr: 'अब्दुल', te: 'అబ్దుల్', ta: 'அப்துல்', bn: 'আবদুল', kn: 'ಅಬ್ದುಲ್', ml: 'അബ്ദുൾ', gu: 'અબ્દુલ', pa: 'ਅਬਦੁਲ' } },
  { id: 'c4', name: { en: 'Lakshmi', hi: 'लक्ष्मी', mr: 'लक्ष्मी', te: 'లక్ష్మి', ta: 'லட்சுமி', bn: 'লক্ষ্মী', kn: 'ಲಕ್ಷ್ಮಿ', ml: 'ലക്ഷ്മി', gu: 'લક્ષ્મી', pa: 'ਲਕਸ਼ਮੀ' } },
  { id: 'c6', name: { en: 'Anil Sharma', hi: 'अनिल शर्मा', mr: 'अनिल शर्मा', te: 'అనిల్ శర్మ', ta: 'அனில் சர்மா', bn: 'অনিল শর্মা', kn: 'ಅನಿಲ್ ಶರ್ಮಾ', ml: 'അനിൽ ശർമ്മ', gu: 'અનિલ શર્મા', pa: 'ਅਨਿਲ ਸ਼ਰਮਾ' } },
];

const KINDS = {
  credit: { icon: '🛒', amounts: [50, 80, 120, 150, 200, 250, 300, 450, 500, 750, 1000], text: { hi: 'ने उधार लिया', mr: 'ने उधार घेतले', te: 'అప్పు తీసుకున్నారు', ta: 'கடன் வாங்கினார்', bn: 'ধার নিল', en: 'took on credit', kn: 'ಉದ್ರಿ ತಗೊಂಡರು', ml: 'കടം വാങ്ങി', gu: 'એ ઉધાર લીધા', pa: 'ਨੇ ਉਧਾਰ ਲਿਆ' } },
  payment: { icon: '💰', amounts: [50, 100, 200, 300, 500, 700, 1000, 1500], text: { hi: 'ने पैसे दिए', mr: 'ने पैसे दिले', te: 'డబ్బు ఇచ్చారు', ta: 'பணம் கொடுத்தார்', bn: 'টাকা দিল', en: 'paid you back', kn: 'ಹಣ ಕೊಟ್ಟರು', ml: 'പണം തന്നു', gu: 'એ પૈસા આપ્યા', pa: 'ਨੇ ਪੈਸੇ ਦਿੱਤੇ' } },
  balance: { icon: '❓', text: { hi: 'का कितना बाकी है? पूछिए', mr: 'चे किती बाकी? विचारा', te: 'బాకీ ఎంత? అడగండి', ta: 'பாக்கி எவ்வளவு? கேளுங்கள்', bn: 'এর কত বাকি? জিজ্ঞেস করুন', en: 'ask how much they owe', kn: 'ಬಾಕಿ ಎಷ್ಟು? ಕೇಳಿ', ml: 'ബാക്കി എത്ര? ചോദിക്കൂ', gu: 'ના કેટલા બાકી? પૂછો', pa: 'ਦਾ ਕਿੰਨਾ ਬਾਕੀ? ਪੁੱਛੋ' } },
  remind: { icon: '🔔', text: { hi: 'को याद दिलाइए', mr: 'ला आठवण करा', te: 'కి గుర్తు చేయండి', ta: 'க்கு நினைவூட்டுங்கள்', bn: 'কে তাগাদা দিন', en: 'send them a reminder', kn: 'ಅವರಿಗೆ ನೆನಪಿಸಿ', ml: 'ഓർമ്മിപ്പിക്കൂ', gu: 'ને યાદ અપાવો', pa: 'ਨੂੰ ਯਾਦ ਕਰਾਓ' } },
  limit: { icon: '📏', amounts: [3000, 5000, 10000], text: { hi: 'की उधार सीमा तय कीजिए', mr: 'ची उधार मर्यादा ठरवा', te: 'అప్పు పరిమితి పెట్టండి', ta: 'கடன் வரம்பு வையுங்கள்', bn: 'এর ধারের সীমা ঠিক করুন', en: 'set their credit limit', kn: 'ಉದ್ರಿ ಮಿತಿ ಇಡಿ', ml: 'കടം പരിധി വയ്ക്കൂ', gu: 'ની ઉધાર મર્યાદા નક્કી કરો', pa: 'ਦੀ ਉਧਾਰ ਹੱਦ ਤੈਅ ਕਰੋ' } },
  dues: { icon: '📋', text: { hi: 'किसका सबसे ज़्यादा बाकी है? पूछिए', mr: 'सर्वात जास्त बाकी कोणाचे? विचारा', te: 'ఎవరు ఎక్కువ బాకీ? అడగండి', ta: 'யார் அதிக பாக்கி? கேளுங்கள்', bn: 'কার সবচেয়ে বেশি বাকি? জিজ্ঞেস করুন', en: 'ask who owes you the most', kn: 'ಯಾರದು ಹೆಚ್ಚು ಬಾಕಿ? ಕೇಳಿ', ml: 'ആർക്കാണ് കൂടുതൽ ബാക്കി? ചോദിക്കൂ', gu: 'સૌથી વધુ બાકી કોના? પૂછો', pa: 'ਸਭ ਤੋਂ ਵੱਧ ਬਾਕੀ ਕਿਸ ਦਾ? ਪੁੱਛੋ' } },
  summary: { icon: '📅', text: { hi: 'आज का हिसाब पूछिए', mr: 'आजचा हिशोब विचारा', te: 'ఈరోజు లెక్క అడగండి', ta: 'இன்றைய கணக்கு கேளுங்கள்', bn: 'আজকের হিসাব জিজ্ঞেস করুন', en: "ask for today's totals", kn: 'ಇವತ್ತಿನ ಲೆಕ್ಕ ಕೇಳಿ', ml: 'ഇന്നത്തെ കണക്ക് ചോദിക്കൂ', gu: 'આજનો હિસાબ પૂછો', pa: 'ਅੱਜ ਦਾ ਹਿਸਾਬ ਪੁੱਛੋ' } },
  undo: { icon: '↶', text: { hi: 'आखिरी एंट्री हटाइए', mr: 'शेवटची नोंद काढा', te: 'చివరి ఎంట్రీ తీసేయండి', ta: 'கடைசி பதிவை நீக்குங்கள்', bn: 'শেষ এন্ট্রি মুছে দিন', en: 'remove the last entry', kn: 'ಕೊನೆಯ ಎಂಟ್ರಿ ತೆಗೆಯಿರಿ', ml: 'അവസാന എൻട്രി മായ്ക്കൂ', gu: 'છેલ્લી એન્ટ્રી કાઢો', pa: 'ਆਖਰੀ ਐਂਟਰੀ ਹਟਾਓ' } },
};

// How often each kind of card comes up: mostly entries, like a real day.
const DECK = ['credit', 'credit', 'credit', 'credit', 'payment', 'payment', 'payment', 'balance', 'balance', 'remind', 'limit', 'dues', 'summary', 'undo'];
const SESSION = 20;

const $ = (id) => document.getElementById(id);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
}

// 'browser': the browser's speech recognition hears the speaker.
// 'flow': the speaker dictates with Wispr Flow into the text box; Flow's text is what gets scored.
const engine = () => $('engine').value;

const state = {
  records: load('khata.bench', []),
  card: null,
  heard: null,
  done: 0,
  listening: false,
};

function newCard() {
  const kind = pick(DECK);
  const k = KINDS[kind];
  const person = ['dues', 'summary', 'undo'].includes(kind) ? null : pick(PEOPLE);
  const amount = k.amounts ? pick(k.amounts) : null;
  state.card = { kind, person, amount };
  state.heard = null;
  renderCard();
}

function renderCard() {
  const lang = $('lang').value;
  const { kind, person, amount } = state.card;
  $('cIcon').textContent = KINDS[kind].icon;
  $('cWho').textContent = person ? person.name[lang] || person.name.en : '';
  $('cWhat').textContent = KINDS[kind].text[lang] || KINDS[kind].text.en;
  $('cAmt').textContent = amount ? `₹${amount.toLocaleString('en-IN')}` : '';
  $('count').textContent = `Card ${Math.min(state.done + 1, SESSION)} of ${SESSION}`;
  $('bar').style.width = `${(100 * state.done) / SESSION}%`;
  $('heard').textContent = 'Tap the mic and speak.';
  $('keep').disabled = true;
  $('redo').disabled = true;
}

function renderSaved() {
  $('saved').textContent = String(state.records.length);
  const list = $('doneList');
  list.innerHTML = '';
  for (const r of state.records.slice(-30).reverse()) {
    const li = document.createElement('li');
    li.textContent = `${r.lang} · ${r.expected.intent}${r.expected.amount ? ` ₹${r.expected.amount}` : ''} → “${r.text}”`;
    list.append(li);
  }
}

// ---------- Listening ----------

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;

function listen() {
  if (engine() === 'flow') { $('flowBox').focus(); return; }
  if (!SR) { $('heard').textContent = 'This browser has no speech recognition. Use Chrome or Edge.'; return; }
  if (state.listening) { rec.stop(); return; }
  rec = new SR();
  rec.lang = SPEECH[$('lang').value];
  rec.interimResults = true;
  rec.maxAlternatives = 3;
  let final = null;
  rec.onstart = () => { state.listening = true; $('mic').classList.add('listening'); $('heard').textContent = 'Listening…'; };
  rec.onresult = (e) => {
    const r = e.results[e.results.length - 1];
    if (r.isFinal) {
      final = { text: r[0].transcript.trim(), confidence: r[0].confidence, alts: Array.from(r, (a) => a.transcript.trim()) };
    }
    $('heard').textContent = r[0].transcript;
  };
  rec.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') $('heard').textContent = '🎤 Microphone blocked. Allow mic access in the address bar.';
  };
  rec.onend = () => {
    state.listening = false;
    $('mic').classList.remove('listening');
    if (!final || !final.text) {
      if ($('heard').textContent === 'Listening…') $('heard').textContent = 'Nothing heard. Tap the mic and try again.';
      return;
    }
    state.heard = final;
    const box = $('heard');
    box.textContent = `“${final.text}”`;
    if (final.alts.length > 1) {
      const small = document.createElement('small');
      small.textContent = `Other guesses: ${final.alts.slice(1).join(' · ')}`;
      box.append(small);
    }
    $('keep').disabled = false;
    $('redo').disabled = false;
  };
  try { rec.start(); } catch { /* already started */ }
}

function keep() {
  if (!state.heard) return;
  const { kind, person, amount } = state.card;
  const expected = { intent: kind };
  if (amount) expected.amount = amount;
  if (person) expected.customer = person.id;
  const speaker = $('speaker').value.trim().replace(/[^\w-]/g, '').slice(0, 12) || 'S?';
  state.records.push({
    id: `${$('lang').value}-${speaker}-${Date.now().toString(36)}`,
    lang: $('lang').value,
    text: state.heard.text,
    alts: state.heard.alts,
    confidence: Math.round((state.heard.confidence || 0) * 100) / 100,
    expected,
    source: engine() === 'flow' ? 'wispr-flow' : 'web-speech',
    noise: $('noise').value,
    speaker,
    ts: new Date().toISOString(),
  });
  save('khata.bench', state.records);
  renderSaved();
  state.done += 1;
  if (state.done >= SESSION) {
    $('count').textContent = `Done: ${SESSION} cards. Download the file below, or keep going.`;
    state.done = 0;
  }
  newCard();
}

function exportFile() {
  if (!state.records.length) return;
  const body = state.records.map((r) => JSON.stringify(r)).join('\n') + '\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], { type: 'application/x-ndjson' }));
  a.download = `bench-${new Date().toISOString().slice(0, 10)}-${state.records.length}.jsonl`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- Start ----------

$('lang').value = load('khata.bench.lang', 'hi');
$('noise').value = load('khata.bench.noise', 'quiet');
$('lang').onchange = () => { save('khata.bench.lang', $('lang').value); renderCard(); };
$('noise').onchange = () => save('khata.bench.noise', $('noise').value);
// Wispr Flow mode: Flow types the whole sentence at once; it is taken as heard
// after a short pause, or on Enter.
function takeFlowText() {
  const text = $('flowBox').value.trim();
  if (!text) return;
  state.heard = { text, alts: [], confidence: null };
  $('heard').textContent = `“${text}”`;
  $('flowBox').value = '';
  $('keep').disabled = false;
  $('redo').disabled = false;
}
let flowTimer = null;
let flowKey = 0;
$('flowBox').addEventListener('keydown', (e) => {
  flowKey = Date.now();
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); clearTimeout(flowTimer); takeFlowText(); }
});
$('flowBox').addEventListener('input', (e) => {
  if (Date.now() - flowKey < 120 || (e.data || '').length < 6 && e.inputType !== 'insertFromPaste') return;
  clearTimeout(flowTimer);
  flowTimer = setTimeout(takeFlowText, 700);
});
$('engine').value = load('khata.bench.engine', 'browser');
const showEngine = () => { $('flowBox').hidden = engine() !== 'flow'; save('khata.bench.engine', engine()); };
$('engine').onchange = showEngine;
showEngine();
$('mic').onclick = listen;
$('keep').onclick = keep;
$('redo').onclick = listen;
$('skip').onclick = newCard;
$('export').onclick = exportFile;
$('clear').onclick = () => {
  if (!state.records.length || !confirm(`Delete all ${state.records.length} saved sentences from this browser?`)) return;
  state.records = [];
  save('khata.bench', state.records);
  renderSaved();
};
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && document.activeElement === document.body) { e.preventDefault(); listen(); }
  if (e.key === 'Enter' && !$('keep').disabled && document.activeElement === document.body) keep();
});

newCard();
renderSaved();
