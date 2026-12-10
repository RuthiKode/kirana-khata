// Kirana Khata frontend: listen -> send the sentence -> show and speak the reply.
// Speech recognition and speech output both run in the browser (Web Speech API),
// so no keys or paid services are needed.
//
// Layout: a first-run welcome (language + quick tour), then a phone app with
// tabs (Home / Customers / History / More) that becomes a two-column dashboard
// on a laptop. All of the UI text follows the language the shopkeeper picked.

// Languages come from the server (/api/langs) and each language's text from its
// pack (/lang/<code>.json): UI labels, examples and the tour. English is the
// default; with another language picked, labels show English and that language.
const I18N = { list: [], packs: {} };
const FALLBACK_LANGS = [{ code: 'en', name: 'English', english: 'English', speech: 'en-IN', scriptRange: 'A-Za-z', sample: 'Ramesh took 200 on credit' }];

async function loadLangs() {
  try {
    const res = await fetch('/api/langs');
    I18N.list = (await res.json()).langs;
    store('khata.langs', I18N.list);
  } catch {
    I18N.list = store('khata.langs') || FALLBACK_LANGS;
  }
}

async function loadPack(code) {
  if (I18N.packs[code]) return I18N.packs[code];
  const res = await fetch(`/lang/${code}.json`);
  if (!res.ok) throw new Error(`No language pack for ${code}`);
  I18N.packs[code] = await res.json();
  return I18N.packs[code];
}

const pack = (code = app.lang) => I18N.packs[code] || I18N.packs.en;
const langMeta = (code = app.lang) => I18N.list.find((l) => l.code === code) || FALLBACK_LANGS[0];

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
  lang: store('khata.lang') || 'en',
  pending: null,
  listening: false,
  recognition: null,
  state: null,
  lastChangedCustomer: null,
  queue: store('khata.queue') || [],
  filter: '',
  editingLimit: null,
};

function fill(text, vars) {
  let out = String(text);
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.replace(`{${k}}`, v);
  return out;
}

// The label in the chosen language (English if the pack lacks it).
function t(key, vars) {
  return fill(pack().ui[key] ?? pack('en').ui[key] ?? key, vars);
}

function bi(key, vars) {
  const en = fill(pack('en').ui[key] ?? key, vars);
  const local = app.lang === 'en' ? null : fill(pack().ui[key] ?? en, vars);
  return { en, local: local && local !== en ? local : null };
}

// One-line bilingual text, for small labels: "Remind · గుర్తు చేయి".
function tb(key, vars) {
  const { en, local } = bi(key, vars);
  return local ? `${en} · ${local}` : en;
}

// Two-line bilingual label: English on top, the chosen language under it.
function biNode(key, vars) {
  const { en, local } = bi(key, vars);
  const wrap = document.createElement('span');
  wrap.className = local ? 'bi' : 'bi solo';
  const top = document.createElement('span');
  top.className = 'bi-en';
  top.textContent = en;
  wrap.append(top);
  if (local) {
    const under = document.createElement('span');
    under.className = 'bi-loc';
    under.lang = app.lang;
    under.textContent = local;
    wrap.append(under);
  }
  return wrap;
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

async function send(text, byVoice = false, audio = null, alts = []) {
  text = text.trim();
  app.usedVoice = byVoice;
  if (!text) return;
  $('heard').textContent = `“${text}”`;
  setMic('busy');
  try {
    // When answering a follow-up ("haan", "Sharma"), the receipt is still the
    // original sentence that named the customer and the amount.
    const receiptAudio = app.pending ? app.pendingAudio : audio;
    const result = await api('/api/command', { text, alts, lang: app.lang, pending: app.pending, audio: receiptAudio || undefined });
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
  // Up to 3 guesses: the server picks the best reading and reads back when they disagree.
  rec.maxAlternatives = 3;

  let finalText = '';
  let finalAlts = [];
  rec.onstart = () => { finalText = ''; finalAlts = []; app.micError = null; app.cancelled = false; app.listening = true; setMic('listening'); startRecording(); };
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) {
        finalText += r[0].transcript;
        finalAlts = Array.from(r, (alt) => alt.transcript.trim()).slice(1);
      }
      else interim += r[0].transcript;
    }
    $('heard').textContent = finalText || interim;
    $('listenText').textContent = finalText || interim;
  };
  rec.onerror = (e) => {
    app.micError = e.error === 'not-allowed' || e.error === 'service-not-allowed'
      ? `🎤 ${tb('micBlocked')}`
      : null;
    // Some phones can't share the mic between recognition and recording.
    if (e.error === 'audio-capture') app.recordingOff = true;
  };
  rec.onend = async () => {
    app.listening = false;
    setMic('idle');
    const audio = await stopRecording();
    if (app.cancelled) { app.cancelled = false; $('heard').textContent = ''; return; }
    if (finalText) send(finalText, true, audio, finalAlts);
    else $('status').textContent = app.micError || tb('noSpeech');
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
  app.recognition.lang = langMeta().speech;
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
  const label = mode === 'listening' ? (app.pending ? tb('answer') : tb('listening')) : tb('idle');
  $('status').textContent = label;
  $('listenStatus').textContent = label;
  $('listen').hidden = mode !== 'listening';
}

// ---------- Speech out ----------

function voiceFor(lang) {
  const voices = window.speechSynthesis?.getVoices() || [];
  const speech = langMeta(lang).speech;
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
  if (!voice) note.textContent = tb('noVoice');
}

// ---------- Reply card ----------

function showReply(result) {
  $('replyCard').hidden = false;
  $('reply').textContent = result.reply;
  $('replyEn').textContent = result.replyEn || '';
  $('replyEn').hidden = !result.replyEn;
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
      choices.append(button(tb('yes'), () => send('yes', false, null, [t('yes')])), button(tb('no'), () => send('no', false, null, [t('no')])));
    }
  }
  if (result.reminder) {
    links.append(link('WhatsApp', whatsapp(result.reminder, result.customerId), 'wa'), link('SMS', result.reminder.sms));
  }
  if (result.notify) {
    links.append(link(`📩 ${tb('notify')}`, whatsapp(result.notify, result.customerId), 'wa'));
  }
  if (result.customerId && (result.notify || result.reminder)) {
    links.append(link(`📄 ${tb('statement')}`, statementUrl(result.customerId)));
  }
  if (result.receipt && result.transactionId) {
    links.append(button(`▶ ${tb('receipt')}`, () => playReceipt(result.transactionId)));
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
  const re = app.lang === 'en' ? null : new RegExp(`[${langMeta().scriptRange}]`);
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
  if (!rows.length) { box.append(el('li', 'empty', tb('allGood'))); return; }
  for (const { c, over, late } of rows) {
    const li = el('li');
    const who = el('div', 'who');
    who.append(el('div', 'n', c.name));
    const why = over ? `${tb('overLimit')} · ${tb('limit')} ${rupees(c.limit)}` : late ? `⏰ ${tb('days', { n: c.overdueDays })}` : tb('topDue');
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
  if (!shown.length) { list.append(el('li', 'empty', tb('noMatch'))); return; }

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
    if (c.balance > c.limit) tags.append(el('span', 'tag red', tb('overLimit')));
    if (c.balance > 0 && c.overdueDays >= 15) tags.append(el('span', c.overdueDays >= 30 ? 'tag red' : 'tag', `⏰ ${c.overdueDays}d`));
    if (tags.childNodes.length) name.append(tags);
    const bal = el('div', 'cust-bal');
    const b = el('b', c.balance > 0 ? '' : 'zero', c.balance > 0 ? rupees(c.balance) : `✓ ${tb('clear')}`);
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
    txt.append(el('span', '', `${tb('limit')} ${rupees(c.limit)}`), el('span', '', used > 1 ? `${rupees(c.balance - c.limit)} ${tb('over')}` : `${Math.round(used * 100)}%`));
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
      input.setAttribute('aria-label', `${tb('setLimit')}: ${c.name}`);
      const save = el('button', '', tb('save'));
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
      if (c.balance > 0) actions.append(button(`🔔 ${tb('remind')}`, () => send(`remind ${c.name}`)));
      actions.append(link(`📄 ${tb('statement')}`, statementUrl(c.id)));
      actions.append(button(`⚙ ${tb('setLimit')}`, () => { app.editingLimit = c.id; renderCustomers(); }));
    }
    li.append(actions);
    list.append(li);
  }
}

function dayLabel(ts) {
  const d = new Date(ts);
  const today = new Date();
  const yest = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return tb('today');
  if (d.toDateString() === yest.toDateString()) return tb('yesterday');
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function renderHistory() {
  const box = $('history');
  box.innerHTML = '';
  const txs = app.state.transactions;
  if (!txs.length) { box.append(el('p', 'empty', tb('empty'))); return; }
  let lastDay = null;
  for (const tx of txs) {
    const day = dayLabel(tx.ts);
    if (day !== lastDay) { box.append(el('div', 'day', day)); lastDay = day; }
    const row = el('div', `entry ${tx.type}`);
    row.append(el('span', 'dot', tx.type === 'credit' ? '↑' : '↓'));
    const what = el('div', 'what');
    what.append(el('div', 'n', tx.name));
    what.append(el('small', '', `${tx.type === 'credit' ? tb('udhaar') : tb('paid')} · ${new Date(tx.ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`));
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
  for (const e of $$('[data-i18n]')) if (pack('en').ui[e.dataset.i18n]) e.replaceChildren(biNode(e.dataset.i18n));
  for (const e of $$('[data-i18n-ph]')) e.placeholder = tb(e.dataset.i18nPh);
  const meta = langMeta();
  $('langPill').textContent = meta.code === 'en' ? 'English' : `${meta.name} · English`;
  updateDemoButtons();
}

async function setLang(code) {
  if (!I18N.list.some((l) => l.code === code)) code = 'en';
  try { await loadPack(code); } catch { code = 'en'; }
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
  for (const l of I18N.list) {
    const card = el('button', 'lang-card');
    card.type = 'button';
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', String(l.code === app.lang));
    card.append(el('span', 'native', l.name), el('span', 'eng', l.code === 'en' ? 'Default' : l.english), el('span', 'sample', `“${l.sample}”`));
    card.onclick = () => onPick(l.code);
    box.append(card);
  }
}

function openLangSheet() {
  langCards($('sheetLangs'), async (code) => { $('langSheet').hidden = true; await setLang(code); });
  $('langSheet').hidden = false;
}

function renderExamples() {
  const box = $('examples');
  box.innerHTML = '';
  for (const ex of pack().examples || []) box.append(button(ex, () => send(ex)));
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
    if (step === 'lang') langCards($('obLangs'), async (code) => { await setLang(code); this.slide = 0; this.go('tour'); });
    if (step === 'tour') this.renderSlide();
    $('onboard').scrollTop = 0;
  },
  renderSlide() {
    const slides = pack().tour || pack('en').tour;
    const [icon, title, desc, eg] = slides[this.slide];
    const card = el('div', 'tour-card');
    card.append(el('div', 'tour-icon', icon), el('h3', '', title), el('p', '', desc), el('span', 'eg', eg));
    $('tour').replaceChildren(card);
    $('tourDots').replaceChildren(...slides.map((_, i) => el('span', i === this.slide ? 'on' : '')));
    $('tourNext').replaceChildren(biNode(this.slide === slides.length - 1 ? 'letsGo' : 'next'));
  },
  next() {
    const slides = pack().tour || pack('en').tour;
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
    if (span) span.replaceChildren(biNode(app.demo ? 'stopDemo' : 'demo'));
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
      await setLang(step.lang);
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
  await loadLangs();
  try { await loadPack('en'); } catch { /* offline with nothing cached */ }
  if (!I18N.list.some((l) => l.code === app.lang)) app.lang = 'en';
  try { await loadPack(app.lang); } catch { app.lang = 'en'; }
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
