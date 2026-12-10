// Kirana Khata frontend: listen -> send the sentence -> show and speak the reply.
// Speech recognition and speech output both run in the browser (Web Speech API),
// so no keys or paid services are needed.

const LANGS = [
  { code: 'hi', speech: 'hi-IN', label: 'हिंदी' },
  { code: 'te', speech: 'te-IN', label: 'తెలుగు' },
  { code: 'mr', speech: 'mr-IN', label: 'मराठी' },
  { code: 'ta', speech: 'ta-IN', label: 'தமிழ்' },
  { code: 'bn', speech: 'bn-IN', label: 'বাংলা' },
  { code: 'en', speech: 'en-IN', label: 'English' },
];

const EXAMPLES = {
  hi: ['Ramesh ne 200 udhaar liye', 'Sunita ne 500 diye', 'Ramesh ka kitna baaki hai?', 'Is hafte kisse paisa lena hai?', 'Lakshmi ko yaad dilao', 'Anil ne 100 udhaar liye', 'Abdul ne 15000 udhaar liye', 'Aaj ka hisaab', 'Wapas karo'],
  te: ['రమేష్ 200 అప్పు తీసుకున్నాడు', 'సునీత 500 ఇచ్చింది', 'రమేష్ బాకీ ఎంత?', 'ఎవరు ఎక్కువ బాకీ ఉన్నారు?', 'లక్ష్మి కి గుర్తు చేయి', 'ఈరోజు లెక్క'],
  mr: ['रमेशने 200 उधार घेतले', 'सुनीताने 500 दिले', 'रमेशचे किती बाकी आहेत?', 'आजचा हिशोब'],
  ta: ['ரமேஷ் 200 கடன் வாங்கினார்', 'சுனிதா 500 கொடுத்தார்', 'ரமேஷ் பாக்கி எவ்வளவு?', 'இன்றைய கணக்கு'],
  bn: ['রমেশ 200 টাকা ধার নিল', 'সুনীতা 500 টাকা দিল', 'রমেশের কত বাকি?', 'আজকের হিসাব'],
  en: ['Ramesh took 200 on credit', 'Sunita paid 500', 'How much does Ramesh owe?', 'Who owes the most?', 'Remind Lakshmi', "Today's summary", 'Undo'],
};

const UI = {
  idle: { hi: 'माइक दबाइए और बोलिए', te: 'మైక్ నొక్కి మాట్లాడండి', mr: 'माइक दाबा आणि बोला', ta: 'மைக்கை அழுத்தி பேசுங்கள்', bn: 'মাইক টিপে বলুন', en: 'Tap the mic and speak' },
  listening: { hi: 'सुन रहा हूँ…', te: 'వింటున్నాను…', mr: 'ऐकतोय…', ta: 'கேட்கிறேன்…', bn: 'শুনছি…', en: 'Listening…' },
  answer: { hi: 'जवाब दीजिए…', te: 'సమాధానం చెప్పండి…', mr: 'उत्तर द्या…', ta: 'பதில் சொல்லுங்கள்…', bn: 'উত্তর দিন…', en: 'Your answer…' },
  yes: { hi: 'हाँ', te: 'అవును', mr: 'हो', ta: 'ஆம்', bn: 'হ্যাঁ', en: 'Yes' },
  no: { hi: 'ना', te: 'వద్దు', mr: 'नाही', ta: 'வேண்டாம்', bn: 'না', en: 'No' },
  notify: { hi: 'ग्राहक को WhatsApp भेजें', te: 'కస్టమర్‌కి WhatsApp పంపండి', mr: 'ग्राहकाला WhatsApp पाठवा', ta: 'வாடிக்கையாளருக்கு WhatsApp அனுப்பு', bn: 'গ্রাহককে WhatsApp পাঠান', en: 'Send customer a WhatsApp' },
  receipt: { hi: 'आवाज़ की रसीद सेव हुई', te: 'వాయిస్ రసీదు సేవ్ అయింది', mr: 'आवाजाची पावती सेव्ह झाली', ta: 'குரல் ரசீது சேமிக்கப்பட்டது', bn: 'ভয়েস রসিদ সেভ হয়েছে', en: 'Voice receipt saved' },
};

const $ = (id) => document.getElementById(id);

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

const app = {
  lang: localStorage.getItem('khata.lang') || 'hi',
  pending: null,
  listening: false,
  recognition: null,
  state: null,
  lastChangedCustomer: null,
  queue: store('khata.queue') || [],
};

function t(key) {
  return UI[key][app.lang] || UI[key].en;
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
  rec.onstart = () => { finalText = ''; app.micError = null; app.listening = true; setMic('listening'); startRecording(); };
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += r[0].transcript;
      else interim += r[0].transcript;
    }
    $('heard').textContent = finalText || interim;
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
  try { app.recognition.start(); } catch { /* already started */ }
}

function setMic(mode) {
  const mic = $('mic');
  mic.classList.toggle('listening', mode === 'listening');
  mic.classList.toggle('busy', mode === 'busy');
  $('status').textContent = mode === 'listening' ? (app.pending ? t('answer') : t('listening')) : t('idle');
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
  if (!synth || !text || !voice) { onDone?.(); return; }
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

// ---------- Rendering ----------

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
    links.append(link('📄 Statement', statementUrl(result.customerId)));
  }
  if (result.receipt && result.transactionId) {
    const play = button(`▶ ${t('receipt')}`, () => playReceipt(result.transactionId));
    play.className = 'receipt';
    links.append(play);
  }
}

// The message plus a link to the customer's own statement page (with voice receipts).
function whatsapp(m, customerId) {
  const text = customerId ? `${m.message}\n🔗 ${statementUrl(customerId)}` : m.message;
  return `https://wa.me/${m.phone || ''}?text=${encodeURIComponent(text)}`;
}

function button(label, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.onclick = onClick;
  return b;
}

function link(label, href, cls) {
  const a = document.createElement('a');
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  a.textContent = label;
  if (cls) a.className = cls;
  return a;
}

function render(state) {
  app.state = state;
  if (state.backup) store('khata.state', state);
  $('shop').textContent = state.shop;
  const badge = $('aiBadge');
  badge.textContent = state.ai.enabled ? `Rules + AI fallback (${state.ai.model})` : 'Rules · no key needed';
  badge.classList.toggle('ai', state.ai.enabled);

  $('sCredit').textContent = rupees(state.summary.credit);
  $('sCollected').textContent = rupees(state.summary.collected);
  $('sTotal').textContent = rupees(state.summary.total);

  const list = $('customers');
  list.innerHTML = '';
  for (const c of state.customers) {
    const li = document.createElement('li');
    if (c.id === app.lastChangedCustomer) li.classList.add('flash');
    const alias = (c.aliases || [])[0];
    li.innerHTML = `<span><span class="name"></span><span class="alias"></span></span>`;
    li.querySelector('.name').textContent = c.name;
    li.querySelector('.alias').textContent = alias || '';
    const right = document.createElement('span');
    const due = document.createElement('span');
    due.className = c.balance > 0 ? 'due' : 'due zero';
    due.textContent = c.balance > 0 ? rupees(c.balance) : '✓ clear';
    right.append(due);
    if (c.balance > 0 && c.overdueDays >= 15) {
      const late = document.createElement('span');
      late.className = c.overdueDays >= 30 ? 'late red' : 'late';
      late.textContent = `⏰ ${c.overdueDays}d`;
      late.title = `The oldest unpaid credit is ${c.overdueDays} days old`;
      right.append(' ', late);
    }
    const stmt = link('📄', statementUrl(c.id));
    stmt.className = 'ghost remind';
    stmt.title = `${c.name}'s statement with voice receipts`;
    right.append(' ', stmt);
    if (c.balance > 0) {
      const r = button('🔔', () => send(`remind ${c.name}`));
      r.className = 'ghost remind';
      r.title = `Send ${c.name} a payment reminder`;
      right.append(' ', r);
    }
    li.append(right);
    list.append(li);
  }

  const hist = $('history');
  hist.innerHTML = '';
  for (const tx of state.transactions.slice(0, 12)) {
    const li = document.createElement('li');
    const what = document.createElement('span');
    what.className = 'what';
    const amt = document.createElement('span');
    amt.className = tx.type;
    amt.textContent = `${tx.type === 'credit' ? '+' : '−'}${rupees(tx.amount)}`;
    what.append(`${tx.name} `, amt, tx.type === 'credit' ? ' udhaar' : ' paid');
    const when = document.createElement('span');
    when.className = 'when';
    when.textContent = new Date(tx.ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    if (tx.audio) {
      const play = button('▶', () => playReceipt(tx.id));
      play.className = 'ghost play';
      play.title = 'Play the voice receipt for this entry';
      play.setAttribute('aria-label', `Play voice receipt: ${tx.name} ${tx.amount}`);
      when.prepend(play, ' ');
    }
    li.append(what, when);
    hist.append(li);
  }
}

function setLang(code) {
  if (code !== app.lang) app.pending = null;
  app.lang = code;
  try { localStorage.setItem('khata.lang', code); } catch { /* ignore */ }
  document.documentElement.lang = code;
  renderLangs();
  renderExamples();
  setMic('idle');
  updateVoiceNote(voiceFor(code));
}

function renderLangs() {
  const box = $('langs');
  box.innerHTML = '';
  for (const l of LANGS) {
    const b = button(l.label, () => setLang(l.code));
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(l.code === app.lang));
    box.append(b);
  }
}

function renderExamples() {
  const box = $('examples');
  box.innerHTML = '';
  for (const ex of EXAMPLES[app.lang]) box.append(button(ex, () => send(ex)));
}

// ---------- Offline queue ----------

function updateNet() {
  const n = app.queue.length;
  const el = $('net');
  el.hidden = navigator.onLine && !n;
  el.textContent = !navigator.onLine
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
  { lang: 'hi', say: 'Ramesh ne 200 udhaar liye', cap: '1/9 · Speak an entry in Hindi: the balance is read back' },
  { lang: 'hi', say: 'Sunita ne 500 diye', cap: '2/9 · A payment comes in' },
  { lang: 'hi', say: 'Anil ne 100 udhaar liye', cap: '3/9 · Two customers named Anil: the app asks which one' },
  { lang: 'hi', say: 'Sharma', cap: '4/9 · The shopkeeper answers by voice' },
  { lang: 'hi', say: 'Abdul ne 15000 udhaar liye', cap: '5/9 · A big amount needs a spoken yes' },
  { lang: 'hi', say: 'haan', cap: '6/9 · Confirmed' },
  { lang: 'te', say: 'రమేష్ బాకీ ఎంత?', cap: '7/9 · Same ledger, now in Telugu' },
  { lang: 'hi', say: 'Lakshmi ko yaad dilao', cap: '8/9 · A polite WhatsApp reminder, ready to send' },
  { lang: 'hi', say: 'Aaj ka hisaab', cap: '9/9 · Today\'s summary, spoken' },
];

async function runDemo() {
  if (app.demo) { app.demo.stop = true; return; }
  const run = { stop: false };
  app.demo = run;
  const btn = $('demoBtn');
  btn.textContent = '■ Stop demo';
  const cap = $('demoCaption');
  cap.hidden = false;
  try {
    cap.textContent = 'Starting with a fresh demo ledger…';
    const fresh = await api('/api/reset', {});
    app.pending = null;
    render(fresh.state);
    for (const step of DEMO) {
      if (run.stop) break;
      setLang(step.lang);
      cap.textContent = step.cap;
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
  btn.textContent = '▶ Guided demo';
  setMic('idle');
  setTimeout(() => { if (!app.demo) cap.hidden = true; }, 8000);
}

// ---------- Install as an app ----------

let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  $('installBtn').hidden = false;
});
window.addEventListener('appinstalled', () => { $('installBtn').hidden = true; });

// ---------- Start ----------

async function init() {
  app.recognition = setupRecognition();
  renderLangs();
  renderExamples();
  setMic('idle');

  $('mic').onclick = () => {
    if (!app.recognition) { $('typeInput').focus(); return; }
    if (app.listening) app.recognition.stop();
    else startListening();
  };
  $('typeForm').onsubmit = (e) => {
    e.preventDefault();
    send($('typeInput').value);
    $('typeInput').value = '';
  };
  $('undoBtn').onclick = async () => {
    const result = await api('/api/undo', { lang: app.lang });
    app.pending = null;
    render(result.state);
    showReply(result);
    speak(result.reply);
  };
  $('resetBtn').onclick = async () => {
    if (!confirm('Reset the ledger to the demo customers?')) return;
    const result = await api('/api/reset', {});
    app.pending = null;
    $('replyCard').hidden = true;
    render(result.state);
  };
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && document.activeElement === document.body) { e.preventDefault(); $('mic').click(); }
  });
  window.speechSynthesis?.addEventListener?.('voiceschanged', () => updateVoiceNote(voiceFor(app.lang)));

  $('demoBtn').onclick = runDemo;
  $('installBtn').onclick = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => {});
    installPrompt = null;
    $('installBtn').hidden = true;
  };
  $('csvLink').href = `/api/export.csv?${q()}`;
  window.addEventListener('online', () => { updateNet(); flushQueue(); });
  window.addEventListener('offline', updateNet);
  updateNet();

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

  try {
    let state = await api('/api/state');
    // The server lost this ledger (a new serverless instance, a wiped disk)?
    // Hand back the copy this browser kept.
    const saved = store('khata.state');
    if (state.fresh && saved?.backup?.transactions?.some((t) => !String(t.id).startsWith('seed-'))) {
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
