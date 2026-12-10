// Kirana Khata frontend: listen -> send the sentence -> show and speak the reply.
// Speech recognition and speech output both run in the browser (Web Speech API),
// so no keys or paid services are needed.
//
// Layout: a first-run welcome (language + quick tour), then a phone app with
// tabs (Home / Customers / History / More) that becomes a two-column dashboard
// on a laptop. All of the UI text follows the language the shopkeeper picked.

const LANGS = [
  { code: 'hi', speech: 'hi-IN', label: 'हिंदी', eng: 'Hindi', sample: 'Ramesh ne 200 udhaar liye' },
  { code: 'te', speech: 'te-IN', label: 'తెలుగు', eng: 'Telugu', sample: 'రమేష్ 200 అప్పు తీసుకున్నాడు' },
  { code: 'mr', speech: 'mr-IN', label: 'मराठी', eng: 'Marathi', sample: 'रमेशने 200 उधार घेतले' },
  { code: 'ta', speech: 'ta-IN', label: 'தமிழ்', eng: 'Tamil', sample: 'ரமேஷ் 200 கடன் வாங்கினார்' },
  { code: 'bn', speech: 'bn-IN', label: 'বাংলা', eng: 'Bengali', sample: 'রমেশ 200 টাকা ধার নিল' },
  { code: 'en', speech: 'en-IN', label: 'English', eng: 'English', sample: 'Ramesh took 200 on credit' },
];

const EXAMPLES = {
  hi: ['Ramesh ne 200 udhaar liye', 'Sunita ne 500 diye', 'Ramesh ka kitna baaki hai?', 'Is hafte kisse paisa lena hai?', 'Lakshmi ko yaad dilao', 'Anil ne 100 udhaar liye', 'Ramesh ki limit 5000 karo', 'Abdul ne 15000 udhaar liye', 'Aaj ka hisaab', 'Wapas karo'],
  te: ['రమేష్ 200 అప్పు తీసుకున్నాడు', 'సునీత 500 ఇచ్చింది', 'రమేష్ బాకీ ఎంత?', 'ఎవరు ఎక్కువ బాకీ ఉన్నారు?', 'లక్ష్మి కి గుర్తు చేయి', 'రమేష్ లిమిట్ 5000', 'ఈరోజు లెక్క'],
  mr: ['रमेशने 200 उधार घेतले', 'सुनीताने 500 दिले', 'रमेशचे किती बाकी आहेत?', 'रमेशची लिमिट 5000', 'आजचा हिशोब'],
  ta: ['ரமேஷ் 200 கடன் வாங்கினார்', 'சுனிதா 500 கொடுத்தார்', 'ரமேஷ் பாக்கி எவ்வளவு?', 'ரமேஷ் லிமிட் 5000', 'இன்றைய கணக்கு'],
  bn: ['রমেশ 200 টাকা ধার নিল', 'সুনীতা 500 টাকা দিল', 'রমেশের কত বাকি?', 'রমেশের লিমিট 5000', 'আজকের হিসাব'],
  en: ['Ramesh took 200 on credit', 'Sunita paid 500', 'How much does Ramesh owe?', 'Who owes the most?', 'Remind Lakshmi', 'Set Ramesh limit to 5000', "Today's summary", 'Undo'],
};

// UI text in each language. Missing entries fall back to English.
const UI = {
  idle: { hi: 'माइक दबाइए और बोलिए', te: 'మైక్ నొక్కి మాట్లాడండి', mr: 'माइक दाबा आणि बोला', ta: 'மைக்கை அழுத்தி பேசுங்கள்', bn: 'মাইক টিপে বলুন', en: 'Tap the mic and speak' },
  listening: { hi: 'सुन रहा हूँ…', te: 'వింటున్నాను…', mr: 'ऐकतोय…', ta: 'கேட்கிறேன்…', bn: 'শুনছি…', en: 'Listening…' },
  answer: { hi: 'जवाब दीजिए…', te: 'సమాధానం చెప్పండి…', mr: 'उत्तर द्या…', ta: 'பதில் சொல்லுங்கள்…', bn: 'উত্তর দিন…', en: 'Your answer…' },
  yes: { hi: 'हाँ', te: 'అవును', mr: 'हो', ta: 'ஆம்', bn: 'হ্যাঁ', en: 'Yes' },
  no: { hi: 'ना', te: 'వద్దు', mr: 'नाही', ta: 'வேண்டாம்', bn: 'না', en: 'No' },
  notify: { hi: 'ग्राहक को WhatsApp भेजें', te: 'కస్టమర్‌కి WhatsApp పంపండి', mr: 'ग्राहकाला WhatsApp पाठवा', ta: 'வாடிக்கையாளருக்கு WhatsApp அனுப்பு', bn: 'গ্রাহককে WhatsApp পাঠান', en: 'Send customer a WhatsApp' },
  receipt: { hi: 'आवाज़ की रसीद', te: 'వాయిస్ రసీదు', mr: 'आवाजाची पावती', ta: 'குரல் ரசீது', bn: 'ভয়েস রসিদ', en: 'Voice receipt' },
  skip: { hi: 'छोड़ें', te: 'దాటవేయి', mr: 'वगळा', ta: 'தவிர்', bn: 'বাদ দিন', en: 'Skip' },
  next: { hi: 'आगे', te: 'తర్వాత', mr: 'पुढे', ta: 'அடுத்து', bn: 'পরের', en: 'Next' },
  letsGo: { hi: 'चलिए शुरू करें', te: 'మొదలుపెడదాం', mr: 'चला सुरू करू', ta: 'தொடங்கலாம்', bn: 'শুরু করি', en: "Let's start" },
  watchDemo: { hi: '▶ 1 मिनट का डेमो देखें', te: '▶ 1 నిమిషం డెమో చూడండి', mr: '▶ 1 मिनिटाचा डेमो पहा', ta: '▶ 1 நிமிட டெமோ பாருங்கள்', bn: '▶ ১ মিনিটের ডেমো দেখুন', en: '▶ Watch a 1-minute demo' },
  home: { hi: 'होम', te: 'హోమ్', mr: 'होम', ta: 'முகப்பு', bn: 'হোম', en: 'Home' },
  customers: { hi: 'ग्राहक', te: 'కస్టమర్లు', mr: 'ग्राहक', ta: 'வாடிக்கையாளர்', bn: 'গ্রাহক', en: 'Customers' },
  historyTab: { hi: 'हिसाब', te: 'లెక్కలు', mr: 'नोंदी', ta: 'பதிவுகள்', bn: 'হিসাব', en: 'History' },
  history: { hi: 'हाल की एंट्री', te: 'ఇటీవలి ఎంట్రీలు', mr: 'अलीकडील नोंदी', ta: 'சமீபத்திய பதிவுகள்', bn: 'সাম্প্রতিক এন্ট্রি', en: 'Recent entries' },
  more: { hi: 'और', te: 'మరిన్ని', mr: 'आणखी', ta: 'மேலும்', bn: 'আরও', en: 'More' },
  todayCredit: { hi: 'आज का उधार', te: 'ఈరోజు అప్పు', mr: 'आजचे उधार', ta: 'இன்று கடன்', bn: 'আজকের ধার', en: 'Udhaar today' },
  collected: { hi: 'आज की वसूली', te: 'ఈరోజు వసూలు', mr: 'आजची वसुली', ta: 'இன்று வசூல்', bn: 'আজ আদায়', en: 'Collected today' },
  totalDue: { hi: 'कुल बाकी', te: 'మొత్తం బాకీ', mr: 'एकूण बाकी', ta: 'மொத்த பாக்கி', bn: 'মোট বাকি', en: 'Total due' },
  attention: { hi: 'ध्यान दें', te: 'గమనించండి', mr: 'लक्ष द्या', ta: 'கவனிக்க வேண்டியவை', bn: 'নজর দিন', en: 'Needs attention' },
  allGood: { hi: 'सब ठीक है 👍', te: 'అంతా బాగుంది 👍', mr: 'सगळं ठीक आहे 👍', ta: 'எல்லாம் சரி 👍', bn: 'সব ঠিক আছে 👍', en: 'All good 👍' },
  seeAll: { hi: 'सब देखें', te: 'అన్నీ చూడండి', mr: 'सर्व पहा', ta: 'அனைத்தும்', bn: 'সব দেখুন', en: 'See all' },
  search: { hi: 'नाम खोजें', te: 'పేరు వెతకండి', mr: 'नाव शोधा', ta: 'பெயர் தேடு', bn: 'নাম খুঁজুন', en: 'Search a name' },
  undo: { hi: 'आखिरी हटाएँ', te: 'చివరిది తీసేయి', mr: 'शेवटची काढा', ta: 'கடைசியை நீக்கு', bn: 'শেষটা মুছুন', en: 'Undo last' },
  typeHere: { hi: '…या यहाँ लिखिए', te: '…లేదా ఇక్కడ రాయండి', mr: '…किंवा इथे लिहा', ta: '…அல்லது இங்கே எழுதுங்கள்', bn: '…অথবা এখানে লিখুন', en: "…or type what you'd say" },
  send: { hi: 'भेजें', te: 'పంపు', mr: 'पाठवा', ta: 'அனுப்பு', bn: 'পাঠান', en: 'Send' },
  trySaying: { hi: 'ऐसे बोलिए', te: 'ఇలా చెప్పండి', mr: 'असे बोला', ta: 'இப்படி சொல்லுங்கள்', bn: 'এভাবে বলুন', en: 'Try saying' },
  demo: { hi: 'डेमो देखें', te: 'డెమో చూడండి', mr: 'डेमो पहा', ta: 'டெமோ', bn: 'ডেমো দেখুন', en: 'Guided demo' },
  stopDemo: { hi: 'डेमो रोकें', te: 'డెమో ఆపు', mr: 'डेमो थांबवा', ta: 'டெமோ நிறுத்து', bn: 'ডেমো থামান', en: 'Stop demo' },
  install: { hi: 'ऐप इंस्टॉल करें', te: 'యాప్ ఇన్‌స్టాల్ చేయండి', mr: 'ॲप इंस्टॉल करा', ta: 'ஆப்பை நிறுவு', bn: 'অ্যাপ ইনস্টল করুন', en: 'Install app' },
  csv: { hi: 'Excel के लिए CSV', te: 'Excel కోసం CSV', mr: 'Excel साठी CSV', ta: 'Excel க்கு CSV', bn: 'Excel-এর জন্য CSV', en: 'Download CSV for Excel' },
  changeLang: { hi: 'भाषा बदलें', te: 'భాష మార్చండి', mr: 'भाषा बदला', ta: 'மொழியை மாற்று', bn: 'ভাষা বদলান', en: 'Change language' },
  tourAgain: { hi: 'परिचय फिर देखें', te: 'పరిచయం మళ్ళీ చూడండి', mr: 'ओळख पुन्हा पहा', ta: 'அறிமுகம் மீண்டும்', bn: 'পরিচিতি আবার দেখুন', en: 'Show the tour again' },
  reset: { hi: 'डेमो डेटा रीसेट करें', te: 'డెమో డేటా రీసెట్', mr: 'डेमो डेटा रीसेट करा', ta: 'டெமோ தரவை மீட்டமை', bn: 'ডেমো ডেটা রিসেট', en: 'Reset demo data' },
  done: { hi: 'हो गया', te: 'అయింది', mr: 'झाले', ta: 'முடிந்தது', bn: 'হয়েছে', en: 'Done' },
  cancel: { hi: 'रद्द करें', te: 'రద్దు', mr: 'रद्द करा', ta: 'ரத்து', bn: 'বাতিল', en: 'Cancel' },
  limit: { hi: 'सीमा', te: 'పరిమితి', mr: 'मर्यादा', ta: 'வரம்பு', bn: 'সীমা', en: 'Limit' },
  overLimit: { hi: 'सीमा पार', te: 'పరిమితి దాటింది', mr: 'मर्यादा ओलांडली', ta: 'வரம்பு மீறியது', bn: 'সীমা পার', en: 'Over limit' },
  setLimit: { hi: 'सीमा बदलें', te: 'పరిమితి మార్చు', mr: 'मर्यादा बदला', ta: 'வரம்பு மாற்று', bn: 'সীমা বদলান', en: 'Set limit' },
  save: { hi: 'सेव करें', te: 'సేవ్', mr: 'सेव्ह करा', ta: 'சேமி', bn: 'সেভ', en: 'Save' },
  remind: { hi: 'याद दिलाएँ', te: 'గుర్తు చేయి', mr: 'आठवण करा', ta: 'நினைவூட்டு', bn: 'তাগাদা দিন', en: 'Remind' },
  statement: { hi: 'खाता', te: 'ఖాతా', mr: 'खाते', ta: 'கணக்கு', bn: 'খাতা', en: 'Statement' },
  clear: { hi: 'बकाया नहीं', te: 'బాకీ లేదు', mr: 'बाकी नाही', ta: 'பாக்கி இல்லை', bn: 'বাকি নেই', en: 'All clear' },
  today: { hi: 'आज', te: 'ఈరోజు', mr: 'आज', ta: 'இன்று', bn: 'আজ', en: 'Today' },
  yesterday: { hi: 'कल', te: 'నిన్న', mr: 'काल', ta: 'நேற்று', bn: 'গতকাল', en: 'Yesterday' },
  udhaar: { hi: 'उधार', te: 'అప్పు', mr: 'उधार', ta: 'கடன்', bn: 'ধার', en: 'Udhaar' },
  paid: { hi: 'जमा', te: 'చెల్లింపు', mr: 'जमा', ta: 'செலுத்தியது', bn: 'জমা', en: 'Paid' },
  days: { hi: '{n} दिन से बाकी', te: '{n} రోజులుగా బాకీ', mr: '{n} दिवसांपासून बाकी', ta: '{n} நாளாக பாக்கி', bn: '{n} দিন ধরে বাকি', en: 'Due for {n} days' },
  topDue: { hi: 'सबसे ज़्यादा बाकी', te: 'ఎక్కువ బాకీ', mr: 'सर्वाधिक बाकी', ta: 'அதிக பாக்கி', bn: 'সবচেয়ে বেশি বাকি', en: 'Owes the most' },
  empty: { hi: 'अभी कोई एंट्री नहीं', te: 'ఇంకా ఎంట్రీలు లేవు', mr: 'अजून नोंदी नाहीत', ta: 'இன்னும் பதிவுகள் இல்லை', bn: 'এখনও কোনো এন্ট্রি নেই', en: 'No entries yet' },
  noMatch: { hi: 'इस नाम का ग्राहक नहीं मिला', te: 'ఈ పేరుతో కస్టమర్ లేరు', mr: 'या नावाचा ग्राहक नाही', ta: 'இந்தப் பெயரில் வாடிக்கையாளர் இல்லை', bn: 'এই নামে গ্রাহক নেই', en: 'No customer with that name' },
  over: { hi: 'पार', te: 'దాటింది', mr: 'ओलांडली', ta: 'மீறியது', bn: 'পার', en: 'over' },
};

const TOUR = {
  hi: [
    ['🎙️', 'बोलिए, लिख जाएगा', 'माइक दबाइए और जैसे ग्राहक से बात करते हैं, वैसे ही बोलिए।', 'Ramesh ne 200 udhaar liye'],
    ['🔊', 'आवाज़ की रसीद', 'हर एंट्री आपकी अपनी आवाज़ में सेव होती है। झगड़ा हो तो सुना दीजिए।', '▶ रमेश +₹200'],
    ['💬', 'WhatsApp पर भेजिए', 'एक टैप में ग्राहक को हिसाब या प्यार से याद दिलाने का संदेश।', 'Lakshmi ko yaad dilao'],
  ],
  te: [
    ['🎙️', 'మాట్లాడండి, రాసేస్తుంది', 'మైక్ నొక్కి కస్టమర్‌తో మాట్లాడినట్టే చెప్పండి.', 'రమేష్ 200 అప్పు తీసుకున్నాడు'],
    ['🔊', 'వాయిస్ రసీదు', 'ప్రతి ఎంట్రీ మీ గొంతులోనే సేవ్ అవుతుంది. గొడవ అయితే వినిపించండి.', '▶ రమేష్ +₹200'],
    ['💬', 'WhatsApp లో పంపండి', 'ఒక్క టచ్‌తో కస్టమర్‌కి లెక్క లేదా గుర్తు సందేశం.', 'లక్ష్మి కి గుర్తు చేయి'],
  ],
  mr: [
    ['🎙️', 'बोला, लिहिले जाईल', 'माइक दाबा आणि ग्राहकाशी बोलता तसे बोला.', 'रमेशने 200 उधार घेतले'],
    ['🔊', 'आवाजाची पावती', 'प्रत्येक नोंद तुमच्या आवाजात सेव्ह होते. वाद झाला तर ऐकवा.', '▶ रमेश +₹200'],
    ['💬', 'WhatsApp वर पाठवा', 'एका टॅपमध्ये ग्राहकाला हिशोब किंवा आठवणीचा संदेश.', 'आजचा हिशोब'],
  ],
  ta: [
    ['🎙️', 'பேசுங்கள், எழுதிவிடும்', 'மைக்கை அழுத்தி வாடிக்கையாளரிடம் பேசுவது போல் சொல்லுங்கள்.', 'ரமேஷ் 200 கடன் வாங்கினார்'],
    ['🔊', 'குரல் ரசீது', 'ஒவ்வொரு பதிவும் உங்கள் குரலிலேயே சேமிக்கப்படும். சர்ச்சை வந்தால் கேட்க வையுங்கள்.', '▶ ரமேஷ் +₹200'],
    ['💬', 'WhatsApp-ல் அனுப்புங்கள்', 'ஒரே தொடுதலில் வாடிக்கையாளருக்கு கணக்கு அல்லது நினைவூட்டல்.', 'இன்றைய கணக்கு'],
  ],
  bn: [
    ['🎙️', 'বলুন, লেখা হয়ে যাবে', 'মাইক টিপে খদ্দেরের সাথে যেভাবে কথা বলেন, সেভাবেই বলুন।', 'রমেশ 200 টাকা ধার নিল'],
    ['🔊', 'ভয়েস রসিদ', 'প্রতিটি এন্ট্রি আপনার নিজের গলায় সেভ হয়। ঝামেলা হলে শুনিয়ে দিন।', '▶ রমেশ +₹200'],
    ['💬', 'WhatsApp-এ পাঠান', 'এক টাচে খদ্দেরকে হিসাব বা তাগাদা পাঠান।', 'আজকের হিসাব'],
  ],
  en: [
    ['🎙️', 'Just say it', 'Tap the mic and speak the way you talk to your customers.', 'Ramesh took 200 on credit'],
    ['🔊', 'Voice receipts', 'Every entry is saved in your own voice. If there is an argument, play it back.', '▶ Ramesh +₹200'],
    ['💬', 'Send on WhatsApp', 'One tap sends the customer their balance or a polite reminder.', 'Remind Lakshmi'],
  ],
};

const $ = (id) => document.getElementById(id);
const $$ = (sel) => [...document.querySelectorAll(sel)];

// Every visitor gets a private ledger, named by a random id kept in this browser.
const SPACE = (() => {
  const make = () => Array.from(crypto.getRandomValues(new Uint8Array(14)), (b) => (b % 36).toString(36)).join('');
  try {
    let id = localStorage.getItem('khata.space');
    if (!/^[a-z0-9]{8,40}$/.test(id || '')) { id = make(); localStorage.setItem('khata.space', id); }
    return id;
  } catch { return make(); }
})();

function store(key, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(key) || 'null');
    if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value));
  } catch { /* storage unavailable */ }
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = () => `s=${encodeURIComponent(SPACE)}`;
const statementUrl = (customerId) => `${location.origin}/statement?c=${encodeURIComponent(customerId)}&${q()}`;
const rupees = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
const isDesktop = () => window.matchMedia('(min-width: 960px)').matches;

const app = {
  lang: store('khata.lang') || 'hi',
  pending: null,
  listening: false,
  recognition: null,
  state: null,
  lastChangedCustomer: null,
  queue: store('khata.queue') || [],
  filter: '',
  editingLimit: null,
};
if (!LANGS.some((l) => l.code === app.lang)) app.lang = 'hi';

function t(key, vars) {
  const entry = UI[key];
  let s = entry ? (entry[app.lang] || entry.en) : key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, v);
  return s;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function button(label, onClick, cls) {
  const b = el('button', cls, label);
  b.type = 'button';
  b.onclick = onClick;
  return b;
}

function link(label, href, cls) {
  const a = el('a', cls, label);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}

// ---------- API ----------

async function api(path, body) {
  const headers = { 'x-space': SPACE };
  if (body) headers['content-type'] = 'application/json';
  const res = await fetch(path, body ? { method: 'POST', headers, body: JSON.stringify(body) } : { headers });
  if (!res.ok) throw new Error(`Server error ${res.status}`);
  return res.json();
}

async function send(text, byVoice = false, audio = null) {
  text = text.trim();
  app.usedVoice = byVoice;
  if (!text) return;
  $('heard').textContent = `“${text}”`;
  setMic('busy');
  try {
    // When answering a follow-up ("haan", "Sharma"), the receipt is still the
    // original sentence that named the customer and the amount.
    const receiptAudio = app.pending ? app.pendingAudio : audio;
    const result = await api('/api/command', { text, lang: app.lang, pending: app.pending, audio: receiptAudio || undefined });
    app.pending = result.status === 'pending' ? result.pending : null;
    app.pendingAudio = app.pending ? receiptAudio : null;
    app.lastChangedCustomer = result.customerId || null;
    render(result.state);
    showReply(result);
    // On a phone, a reply that needs a tap (yes/no, WhatsApp) is shown on Home.
    if (!isDesktop() && currentView() !== 'home' && (app.pending || result.notify || result.reminder || result.intent !== 'limit')) showView('home');
    await new Promise((done) => speak(result.reply, () => {
      // Keep the conversation hands-free when the app asked a question.
      if (app.pending && app.recognition && app.usedVoice) startListening();
      done();
    }));
  } catch (err) {
    if (err instanceof TypeError || !navigator.onLine) {
      // No connection: keep the sentence on this phone and add it once we're back online.
      if (!app.pending) {
        app.queue.push({ text, lang: app.lang });
        store('khata.queue', app.queue);
        updateNet();
        showReply({ reply: `📶 No internet. Saved on this phone: “${text}”. It will be added when you're back online (${app.queue.length} waiting).` });
      } else {
        showReply({ reply: '📶 No internet. Please answer again once you are back online.' });
      }
    } else {
      showReply({ reply: `⚠️ ${err.message}` });
    }
  } finally {
    if (!app.listening) setMic('idle');
  }
}

// ---------- Speech in ----------

function setupRecognition() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    $('voiceNote').hidden = false;
    $('voiceNote').textContent = 'This browser has no speech recognition. Open the app in Chrome or Edge to speak, or type below.';
    return null;
  }
  const rec = new SR();
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;

  let finalText = '';
  rec.onstart = () => { finalText = ''; app.micError = null; app.cancelled = false; app.listening = true; setMic('listening'); startRecording(); };
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += r[0].transcript;
      else interim += r[0].transcript;
    }
    $('heard').textContent = finalText || interim;
    $('listenText').textContent = finalText || interim;
  };
  rec.onerror = (e) => {
    app.micError = e.error === 'not-allowed' || e.error === 'service-not-allowed'
      ? '🎤 Microphone blocked. Allow mic access in the address bar, or type below.'
      : null;
    // Some phones can't share the mic between recognition and recording.
    if (e.error === 'audio-capture') app.recordingOff = true;
  };
  rec.onend = async () => {
    app.listening = false;
    setMic('idle');
    const audio = await stopRecording();
    if (app.cancelled) { app.cancelled = false; $('heard').textContent = ''; return; }
    if (finalText) send(finalText, true, audio);
    else if (app.micError) $('status').textContent = app.micError;
  };
  return rec;
}

// ---------- Voice receipts ----------
// While the browser recognises speech, we also record the same sentence, so it
// can be played back later if a customer disputes an entry.

async function startRecording() {
  if (app.recordingOff || !window.MediaRecorder || !navigator.mediaDevices?.getUserMedia) return;
  try {
    app.micStream = app.micStream || await navigator.mediaDevices.getUserMedia({ audio: true });
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m));
    const recorder = new MediaRecorder(app.micStream, type ? { mimeType: type, audioBitsPerSecond: 24000 } : undefined);
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.start();
    app.recorder = { recorder, chunks };
  } catch {
    app.recordingOff = true;
  }
}

function stopRecording() {
  const current = app.recorder;
  app.recorder = null;
  if (!current || current.recorder.state === 'inactive') return Promise.resolve(null);
  return new Promise((resolve) => {
    current.recorder.onstop = () => {
      const blob = new Blob(current.chunks, { type: current.recorder.mimeType || 'audio/webm' });
      if (!blob.size || blob.size > 600 * 1024) return resolve(null);
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    };
    current.recorder.stop();
  });
}

function playReceipt(txId) {
  window.speechSynthesis?.cancel();
  new Audio(`/api/audio?id=${encodeURIComponent(txId)}&${q()}`).play().catch(() => {});
}

function startListening() {
  if (!app.recognition || app.listening) return;
  window.speechSynthesis?.cancel();
  app.recognition.lang = LANGS.find((l) => l.code === app.lang).speech;
  $('listenText').textContent = '';
  try { app.recognition.start(); } catch { /* already started */ }
}

function toggleMic() {
  if (!app.recognition) { showView('home'); $('typeInput').focus(); return; }
  if (app.listening) app.recognition.stop();
  else { if (!isDesktop()) showView('home'); startListening(); }
}

function setMic(mode) {
  $('mic').classList.toggle('listening', mode === 'listening');
  $('mic').classList.toggle('busy', mode === 'busy');
  $('fab').classList.toggle('listening', mode === 'listening');
  const label = mode === 'listening' ? (app.pending ? t('answer') : t('listening')) : t('idle');
  $('status').textContent = label;
  $('listenStatus').textContent = label;
  $('listen').hidden = mode !== 'listening';
}

// ---------- Speech out ----------

function voiceFor(lang) {
  const voices = window.speechSynthesis?.getVoices() || [];
  const speech = LANGS.find((l) => l.code === lang).speech;
  return voices.find((v) => v.lang === speech) || voices.find((v) => v.lang.toLowerCase().startsWith(lang)) || null;
}

function speak(text, onDone) {
  const synth = window.speechSynthesis;
  const voice = voiceFor(app.lang);
  updateVoiceNote(voice);
  if (!synth || !text || !voice) { setTimeout(() => onDone?.(), 600); return; }
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/₹/g, ''));
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = 0.95;
  u.onend = () => onDone?.();
  u.onerror = () => onDone?.();
  synth.speak(u);
}

function updateVoiceNote(voice) {
  if (!window.SpeechRecognition && !window.webkitSpeechRecognition) return;
  const note = $('voiceNote');
  note.hidden = Boolean(voice);
  if (!voice) note.textContent = 'No spoken voice for this language on this device, so replies are shown on screen.';
}

// ---------- Reply card ----------

function showReply(result) {
  $('replyCard').hidden = false;
  $('reply').textContent = result.reply;
  const choices = $('choices');
  const links = $('links');
  choices.innerHTML = '';
  links.innerHTML = '';

  if (result.status === 'pending' && result.pending) {
    if (result.pending.type === 'choose') {
      for (const id of result.pending.options) {
        const c = app.state.customers.find((x) => x.id === id);
        if (c) choices.append(button(c.name, () => send(c.name)));
      }
    } else {
      choices.append(button(t('yes'), () => send('haan')), button(t('no'), () => send('nahi')));
    }
  }
  if (result.reminder) {
    links.append(link('WhatsApp', whatsapp(result.reminder, result.customerId), 'wa'), link('SMS', result.reminder.sms));
  }
  if (result.notify) {
    links.append(link(`📩 ${t('notify')}`, whatsapp(result.notify, result.customerId), 'wa'));
  }
  if (result.customerId && (result.notify || result.reminder)) {
    links.append(link(`📄 ${t('statement')}`, statementUrl(result.customerId)));
  }
  if (result.receipt && result.transactionId) {
    links.append(button(`▶ ${t('receipt')}`, () => playReceipt(result.transactionId)));
  }
}

// The message plus a link to the customer's own statement page (with voice receipts).
function whatsapp(m, customerId) {
  const text = customerId ? `${m.message}\n🔗 ${statementUrl(customerId)}` : m.message;
  return `https://wa.me/${m.phone || ''}?text=${encodeURIComponent(text)}`;
}

// ---------- Rendering ----------

const AVATAR_COLORS = ['#c8501a', '#167a43', '#7c3aed', '#0e7490', '#b45309', '#be185d', '#4d7c0f', '#1d4ed8'];
function avatar(name) {
  const initials = name.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const a = el('span', 'avatar', initials);
  a.style.background = AVATAR_COLORS[h % AVATAR_COLORS.length];
  return a;
}

// The name in the shopkeeper's script when we know it.
function localName(c) {
  const scripts = { hi: /[ऀ-ॿ]/, mr: /[ऀ-ॿ]/, bn: /[ঀ-৿]/, ta: /[஀-௿]/, te: /[ఀ-౿]/ };
  const re = scripts[app.lang];
  return (re && (c.aliases || []).find((a) => re.test(a))) || '';
}

function render(state) {
  app.state = state;
  if (state.backup) store('khata.state', state);
  $('shop').textContent = state.shop;
  $('aiBadge').textContent = state.ai?.enabled ? `Understanding: rules + AI fallback (${state.ai.model})` : 'Understanding: built-in rules · no API key needed';

  $('sCredit').textContent = rupees(state.summary.credit);
  $('sCollected').textContent = rupees(state.summary.collected);
  $('sTotal').textContent = rupees(state.summary.total);

  renderAttention();
  renderCustomers();
  renderHistory();
}

function renderAttention() {
  const box = $('attention');
  box.innerHTML = '';
  const owing = app.state.customers.filter((c) => c.balance > 0);
  const flagged = owing
    .map((c) => ({ c, over: c.balance > c.limit, late: c.overdueDays >= 15 }))
    .filter((x) => x.over || x.late)
    .sort((a, b) => (b.over - a.over) || (b.c.overdueDays - a.c.overdueDays));
  const rows = flagged.length ? flagged.slice(0, 4) : owing.slice(0, 2).map((c) => ({ c }));
  if (!rows.length) { box.append(el('li', 'empty', t('allGood'))); return; }
  for (const { c, over, late } of rows) {
    const li = el('li');
    const who = el('div', 'who');
    who.append(el('div', 'n', c.name));
    const why = over ? `${t('overLimit')} · ${t('limit')} ${rupees(c.limit)}` : late ? `⏰ ${t('days', { n: c.overdueDays })}` : t('topDue');
    who.append(el('div', 'why', why));
    li.append(avatar(c.name), who, el('span', 'amt', rupees(c.balance)));
    li.append(button('🔔', () => send(`remind ${c.name}`), 'play'));
    box.append(li);
  }
}

function renderCustomers() {
  const list = $('customers');
  list.innerHTML = '';
  const f = app.filter.trim().toLowerCase();
  const shown = app.state.customers.filter((c) => !f || [c.name, ...(c.aliases || [])].some((n) => n.toLowerCase().includes(f)));
  $('custCount').textContent = String(app.state.customers.length);
  if (!shown.length) { list.append(el('li', 'empty', t('noMatch'))); return; }

  for (const c of shown) {
    const li = el('li', 'cust');
    if (c.id === app.lastChangedCustomer) li.classList.add('flash');

    const top = el('div', 'cust-top');
    const name = el('div', 'cust-name');
    const line = el('div');
    line.append(el('span', 'n', c.name));
    const alias = localName(c);
    if (alias) line.append(el('span', 'a', alias));
    name.append(line);
    const tags = el('div', 'tags');
    if (c.balance > c.limit) tags.append(el('span', 'tag red', t('overLimit')));
    if (c.balance > 0 && c.overdueDays >= 15) tags.append(el('span', c.overdueDays >= 30 ? 'tag red' : 'tag', `⏰ ${c.overdueDays}d`));
    if (tags.childNodes.length) name.append(tags);
    const bal = el('div', 'cust-bal');
    const b = el('b', c.balance > 0 ? '' : 'zero', c.balance > 0 ? rupees(c.balance) : `✓ ${t('clear')}`);
    bal.append(b);
    top.append(avatar(c.name), name, bal);
    li.append(top);

    // How much of the credit limit is used.
    const used = Math.max(0, c.balance) / c.limit;
    const lim = el('div', `limit${used > 1 ? ' over' : used >= 0.75 ? ' warn' : ''}`);
    const bar = el('div', 'limit-bar');
    const fill = el('i');
    fill.style.width = `${Math.min(100, Math.round(used * 100))}%`;
    bar.append(fill);
    const txt = el('div', 'limit-txt');
    txt.append(el('span', '', `${t('limit')} ${rupees(c.limit)}`), el('span', '', used > 1 ? `${rupees(c.balance - c.limit)} ${t('over')}` : `${Math.round(used * 100)}%`));
    lim.append(bar, txt);
    li.append(lim);

    const actions = el('div', 'cust-actions');
    if (app.editingLimit === c.id) {
      const form = el('form', 'limit-form');
      const input = el('input');
      input.type = 'number';
      input.min = '100';
      input.step = '100';
      input.inputMode = 'numeric';
      input.value = String(c.limit);
      input.setAttribute('aria-label', `${t('setLimit')}: ${c.name}`);
      const save = el('button', '', t('save'));
      save.type = 'submit';
      form.append(input, save, button('✕', () => { app.editingLimit = null; renderCustomers(); }));
      form.onsubmit = (e) => {
        e.preventDefault();
        const amount = Math.round(Number(input.value));
        app.editingLimit = null;
        // Goes through the same pipeline as speech, so the reply is spoken too.
        if (amount > 0) send(`${c.name} limit ${amount}`);
        else renderCustomers();
      };
      actions.append(form);
      setTimeout(() => input.focus(), 0);
    } else {
      if (c.balance > 0) actions.append(button(`🔔 ${t('remind')}`, () => send(`remind ${c.name}`)));
      actions.append(link(`📄 ${t('statement')}`, statementUrl(c.id)));
      actions.append(button(`⚙ ${t('setLimit')}`, () => { app.editingLimit = c.id; renderCustomers(); }));
    }
    li.append(actions);
    list.append(li);
  }
}

function dayLabel(ts) {
  const d = new Date(ts);
  const today = new Date();
  const yest = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return t('today');
  if (d.toDateString() === yest.toDateString()) return t('yesterday');
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function renderHistory() {
  const box = $('history');
  box.innerHTML = '';
  const txs = app.state.transactions;
  if (!txs.length) { box.append(el('p', 'empty', t('empty'))); return; }
  let lastDay = null;
  for (const tx of txs) {
    const day = dayLabel(tx.ts);
    if (day !== lastDay) { box.append(el('div', 'day', day)); lastDay = day; }
    const row = el('div', `entry ${tx.type}`);
    row.append(el('span', 'dot', tx.type === 'credit' ? '↑' : '↓'));
    const what = el('div', 'what');
    what.append(el('div', 'n', tx.name));
    what.append(el('small', '', `${tx.type === 'credit' ? t('udhaar') : t('paid')} · ${new Date(tx.ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`));
    row.append(what);
    if (tx.audio) {
      const play = button('▶', () => playReceipt(tx.id), 'play');
      play.title = 'Play the voice receipt for this entry';
      play.setAttribute('aria-label', `Play voice receipt: ${tx.name} ${tx.amount}`);
      row.append(play);
    }
    row.append(el('span', 'amt', `${tx.type === 'credit' ? '+' : '−'}${rupees(tx.amount)}`));
    box.append(row);
  }
}

// ---------- Language ----------

function applyI18n() {
  document.documentElement.lang = app.lang;
  for (const e of $$('[data-i18n]')) if (UI[e.dataset.i18n]) e.textContent = t(e.dataset.i18n);
  for (const e of $$('[data-i18n-ph]')) e.placeholder = t(e.dataset.i18nPh);
  $('langPill').textContent = LANGS.find((l) => l.code === app.lang).label;
  updateDemoButtons();
}

function setLang(code) {
  if (code !== app.lang) app.pending = null;
  app.lang = code;
  store('khata.lang', code);
  applyI18n();
  renderExamples();
  setMic('idle');
  updateVoiceNote(voiceFor(code));
  if (app.state) render(app.state);
}

function langCards(box, onPick) {
  box.innerHTML = '';
  for (const l of LANGS) {
    const card = el('button', 'lang-card');
    card.type = 'button';
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', String(l.code === app.lang));
    card.append(el('span', 'native', l.label), el('span', 'eng', l.eng), el('span', 'sample', `“${l.sample}”`));
    card.onclick = () => onPick(l.code);
    box.append(card);
  }
}

function openLangSheet() {
  langCards($('sheetLangs'), (code) => { setLang(code); $('langSheet').hidden = true; });
  $('langSheet').hidden = false;
}

function renderExamples() {
  const box = $('examples');
  box.innerHTML = '';
  for (const ex of EXAMPLES[app.lang]) box.append(button(ex, () => send(ex)));
}

// ---------- Views (phone tabs) ----------

function currentView() {
  return $('app').dataset.view;
}

function showView(name) {
  if (!['home', 'customers', 'history', 'more'].includes(name)) name = 'home';
  $('app').dataset.view = name;
  for (const tab of $$('.tab')) tab.classList.toggle('on', tab.dataset.go === name);
  if (location.hash !== `#${name}`) history.replaceState(null, '', `#${name}`);
  if (!isDesktop()) window.scrollTo({ top: 0 });
}

// ---------- First run: welcome, language, tour ----------

const onboarding = {
  slide: 0,
  open(step = 'welcome') {
    $('onboard').hidden = false;
    this.go(step);
  },
  go(step) {
    for (const s of $$('.ob-step')) s.hidden = s.dataset.step !== step;
    if (step === 'lang') langCards($('obLangs'), (code) => { setLang(code); this.slide = 0; this.go('tour'); });
    if (step === 'tour') this.renderSlide();
    $('onboard').scrollTop = 0;
  },
  renderSlide() {
    const slides = TOUR[app.lang] || TOUR.en;
    const [icon, title, desc, eg] = slides[this.slide];
    const card = el('div', 'tour-card');
    card.append(el('div', 'tour-icon', icon), el('h3', '', title), el('p', '', desc), el('span', 'eg', eg));
    $('tour').replaceChildren(card);
    $('tourDots').replaceChildren(...slides.map((_, i) => el('span', i === this.slide ? 'on' : '')));
    $('tourNext').textContent = this.slide === slides.length - 1 ? t('letsGo') : t('next');
  },
  next() {
    const slides = TOUR[app.lang] || TOUR.en;
    if (this.slide < slides.length - 1) { this.slide += 1; this.renderSlide(); } else this.finish();
  },
  finish() {
    store('khata.onboarded', true);
    $('onboard').hidden = true;
    showView('home');
  },
};

// ---------- Offline queue ----------

function updateNet() {
  const n = app.queue.length;
  const box = $('net');
  box.hidden = navigator.onLine && !n;
  box.textContent = !navigator.onLine
    ? `📶 Offline. You can still read the khata${n ? `; ${n} entr${n === 1 ? 'y is' : 'ies are'} waiting to be added` : ''}.`
    : `Adding ${n} saved entr${n === 1 ? 'y' : 'ies'}…`;
}

async function flushQueue() {
  if (!app.queue.length || app.flushing || !navigator.onLine) return;
  app.flushing = true;
  try {
    while (app.queue.length && !app.pending) {
      const item = app.queue[0];
      const result = await api('/api/command', { text: item.text, lang: item.lang, pending: null });
      app.queue.shift();
      store('khata.queue', app.queue);
      render(result.state);
      showReply({ ...result, reply: `✅ ${result.reply}` });
      if (result.status === 'pending') { app.pending = result.pending; app.lang = item.lang; }
    }
  } catch { /* still offline: keep the rest */ }
  app.flushing = false;
  updateNet();
}

// ---------- Guided demo ----------
// Plays a scripted run through the real pipeline, so judges can see everything
// without a microphone. It uses this visitor's own private ledger.

const DEMO = [
  { lang: 'hi', say: 'Ramesh ne 200 udhaar liye', cap: 'Speak an entry in Hindi: the balance is read back' },
  { lang: 'hi', say: 'Sunita ne 500 diye', cap: 'A payment comes in' },
  { lang: 'hi', say: 'Anil ne 100 udhaar liye', cap: 'Two customers named Anil: the app asks which one' },
  { lang: 'hi', say: 'Sharma', cap: 'The shopkeeper answers by voice' },
  { lang: 'hi', say: 'Ramesh ne 1500 udhaar liye', cap: 'Ramesh would cross his ₹2,000 credit limit: it asks first' },
  { lang: 'hi', say: 'haan', cap: 'The shopkeeper decides: yes, write it' },
  { lang: 'hi', say: 'Ramesh ki limit 5000 karo', cap: 'Raise a customer\'s limit by voice' },
  { lang: 'te', say: 'రమేష్ బాకీ ఎంత?', cap: 'Same ledger, now in Telugu' },
  { lang: 'hi', say: 'Lakshmi ko yaad dilao', cap: 'A polite WhatsApp reminder, ready to send' },
  { lang: 'hi', say: 'Aaj ka hisaab', cap: 'Today\'s summary, spoken' },
];

function updateDemoButtons() {
  for (const b of $$('[data-action="demo"]')) {
    const span = b.querySelector('[data-i18n]');
    if (span) span.textContent = app.demo ? t('stopDemo') : t('demo');
  }
}

async function runDemo() {
  if (app.demo) { app.demo.stop = true; return; }
  const run = { stop: false };
  app.demo = run;
  updateDemoButtons();
  showView('home');
  const cap = $('demoCaption');
  cap.hidden = false;
  try {
    cap.textContent = 'Starting with a fresh demo ledger…';
    const fresh = await api('/api/reset', {});
    app.pending = null;
    render(fresh.state);
    for (const [i, step] of DEMO.entries()) {
      if (run.stop) break;
      setLang(step.lang);
      cap.textContent = `${i + 1}/${DEMO.length} · ${step.cap}`;
      $('heard').textContent = `“${step.say}”`;
      await sleep(1100);
      if (run.stop) break;
      await send(step.say);
      await sleep(1500);
    }
    cap.textContent = run.stop ? 'Demo stopped.' : 'That was the whole flow. Now tap the mic and say something yourself.';
  } catch (err) {
    cap.textContent = `Demo stopped: ${err.message}`;
  }
  app.demo = null;
  updateDemoButtons();
  setMic('idle');
  setTimeout(() => { if (!app.demo) cap.hidden = true; }, 8000);
}

// ---------- Install as an app ----------

let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  for (const b of $$('[data-action="install"]')) b.hidden = false;
});
window.addEventListener('appinstalled', () => { for (const b of $$('[data-action="install"]')) b.hidden = true; });

// ---------- Start ----------

async function undoLast() {
  const result = await api('/api/undo', { lang: app.lang });
  app.pending = null;
  render(result.state);
  showReply(result);
  speak(result.reply);
}

async function resetDemo() {
  if (!confirm('Reset the ledger to the demo customers?')) return;
  const result = await api('/api/reset', {});
  app.pending = null;
  $('replyCard').hidden = true;
  render(result.state);
}

function bindActions() {
  const actions = {
    demo: runDemo,
    lang: openLangSheet,
    tour: () => { onboarding.slide = 0; onboarding.open('tour'); },
    reset: resetDemo,
    install: async () => {
      if (!installPrompt) return;
      installPrompt.prompt();
      await installPrompt.userChoice.catch(() => {});
      installPrompt = null;
      for (const b of $$('[data-action="install"]')) b.hidden = true;
    },
  };
  for (const b of $$('[data-action]')) {
    if (b.dataset.action === 'csv') b.href = `/api/export.csv?${q()}`;
    else if (actions[b.dataset.action]) b.addEventListener('click', actions[b.dataset.action]);
  }
  for (const b of $$('[data-go]')) b.addEventListener('click', () => showView(b.dataset.go));

  $('mic').onclick = toggleMic;
  $('fab').onclick = toggleMic;
  $('listenDone').onclick = () => app.recognition?.stop();
  $('listenCancel').onclick = () => { app.cancelled = true; app.recognition?.abort(); };
  $('langPill').onclick = openLangSheet;
  $('langSheet').onclick = (e) => { if (e.target === $('langSheet')) $('langSheet').hidden = true; };
  $('typeForm').onsubmit = (e) => {
    e.preventDefault();
    send($('typeInput').value);
    $('typeInput').value = '';
  };
  $('search').oninput = (e) => { app.filter = e.target.value; renderCustomers(); };
  $('undoBtn').onclick = undoLast;

  $('tourNext').onclick = () => onboarding.next();
  for (const b of $$('[data-ob]')) {
    b.onclick = () => {
      const what = b.dataset.ob;
      if (what === 'toLang') onboarding.go('lang');
      else if (what === 'skip') onboarding.finish();
      else if (what === 'demo') { onboarding.finish(); runDemo(); }
    };
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { $('langSheet').hidden = true; if (app.listening) { app.cancelled = true; app.recognition?.abort(); } }
    if (e.code === 'Space' && document.activeElement === document.body && $('onboard').hidden) { e.preventDefault(); toggleMic(); }
  });
  window.addEventListener('hashchange', () => showView(location.hash.slice(1)));
  window.speechSynthesis?.addEventListener?.('voiceschanged', () => updateVoiceNote(voiceFor(app.lang)));
  window.addEventListener('online', () => { updateNet(); flushQueue(); });
  window.addEventListener('offline', updateNet);
}

async function init() {
  app.recognition = setupRecognition();
  bindActions();
  applyI18n();
  renderExamples();
  setMic('idle');
  showView(location.hash.slice(1) || 'home');
  updateNet();
  if (!store('khata.onboarded')) onboarding.open('welcome');

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

  try {
    let state = await api('/api/state');
    // The server lost this ledger (a new serverless instance, a wiped disk)?
    // Hand back the copy this browser kept.
    const saved = store('khata.state');
    if (state.fresh && saved?.backup?.transactions?.some((tx) => !String(tx.id).startsWith('seed-'))) {
      const back = await api('/api/restore', saved.backup).catch(() => null);
      if (back?.ok) state = back.state;
    }
    render(state);
    flushQueue();
  } catch {
    // Offline at start-up: show the last khata this phone saw.
    const saved = store('khata.state');
    if (saved) render(saved);
    showReply({ reply: '📶 Offline. Showing your last saved khata.' });
  }
}

init();
