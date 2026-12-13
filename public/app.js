// Kirana Khata frontend: listen -> send the sentence -> show and speak the reply.
// Speech recognition and speech output both run in the browser (Web Speech API),
// so no keys or paid services are needed.
//
// The screen is a khata: a page total, ruled ledgers with udhaar and jama
// columns, and a receipt slip for every reply. On a phone there are tabs and one
// Speak button; on a laptop a voice desk sits beside the ledgers.

// ---------- Languages ----------
// Languages come from the server (/api/langs) and each language's text from its
// pack (/lang/<code>.json). English is the default; with another language
// picked, labels show English and that language.

const I18N = { list: [], packs: {} };
const FALLBACK_LANGS = [{ code: 'en', name: 'English', english: 'English', speech: 'en-IN', scriptRange: 'A-Za-z', sample: 'Ramesh took 200 on credit' }];
// Fonts for scripts Mukta does not cover; loaded only when that language is picked.
const SCRIPT_FONTS = { te: 'Noto Sans Telugu', ta: 'Noto Sans Tamil', bn: 'Noto Sans Bengali', kn: 'Noto Sans Kannada', ml: 'Noto Sans Malayalam', gu: 'Noto Sans Gujarati', pa: 'Noto Sans Gurmukhi' };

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
  // A regional variant ("en-gb") shares its base language's pack.
  const res = await fetch(`/lang/${code.split('-')[0]}.json`);
  const data = res.ok ? await res.json() : null;
  if (!data?.ui) throw new Error(`No language pack for ${code}`);
  I18N.packs[code] = data;
  return data;
}

const pack = (code = app.lang) => I18N.packs[code] || I18N.packs.en;
const langMeta = (code = app.lang) => I18N.list.find((l) => l.code === code) || FALLBACK_LANGS[0];

function useScriptFont(code) {
  const family = SCRIPT_FONTS[code];
  $('scriptFont').href = family ? `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}:wght@400;500;600;700&display=swap` : '';
  document.documentElement.style.setProperty('--script', family ? `"${family}"` : '"Mukta"');
}

// ---------- Small helpers ----------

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
const statementUrl = (customerId) => `${location.origin}/statement?t=${app.state.customers.find((c) => c.id === customerId)?.statement || ''}`;
const rupees = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
const isDesktop = () => window.matchMedia('(min-width: 960px)').matches;
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const app = {
  lang: store('khata.lang') || 'en',
  pending: null,
  listening: false,
  recognition: null,
  state: null,
  lastChangedCustomer: null,
  queue: store('khata.queue') || [],
  filter: '',
  dayFilter: 'all',
  openCustomer: null,
  editingLimit: false,
  addKind: 'credit',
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
  const local = app.lang.startsWith('en') ? null : fill(pack().ui[key] ?? en, vars);
  return { en, local: local && local !== en ? local : null };
}

// One-line bilingual text for small labels: "Remind · గుర్తు చేయి".
function tb(key, vars) {
  const { en, local } = bi(key, vars);
  return local ? `${en} · ${local}` : en;
}

// Two-line bilingual label: English on top, the chosen language under it.
function biNode(key, vars) {
  const { en, local } = bi(key, vars);
  const wrap = el('span', local ? 'bi' : 'bi solo');
  wrap.append(el('span', 'bi-en', en));
  if (local) {
    const under = el('span', 'bi-loc', local);
    under.lang = app.lang;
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

function icon(name, cls = 'ic') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

function button(content, onClick, cls) {
  const b = el('button', cls);
  b.type = 'button';
  if (typeof content === 'string') b.textContent = content; else b.append(...[].concat(content));
  b.onclick = onClick;
  return b;
}

function link(content, href, cls) {
  const a = el('a', cls);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  a.append(...[].concat(content));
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

// source: where the sentence came from, 'browser' speech, 'wispr-flow' or 'typed'.
async function send(text, byVoice = false, audio = null, alts = [], source = 'typed', wav = null) {
  text = text.trim();
  app.usedVoice = byVoice;
  // "Close" puts the open khata away without a tap.
  if (app.openCustomer && /^close(?: it| (?:the )?account)?[.!]?$/i.test(text)) {
    closeSheet('custSheet');
    if (app.shop) resumeShop();
    return;
  }
  if (!text && !wav) return;
  $('heard').textContent = text ? `“${text}”` : '…';
  setMic('busy');
  const session = app.shop;
  const command = { text, alts, source, lang: app.lang, pending: { commandId: newId(), question: app.pending } };
  try {
    // When answering a follow-up ("haan", "Sharma"), the receipt is still the
    // original sentence that named the customer and the amount.
    const receiptAudio = app.pending ? app.pendingAudio : audio;
    const result = await api('/api/command', { ...command, wav: wav || undefined, audio: receiptAudio || undefined });
    if (result.heard) $('heard').textContent = `“${result.heard}”`;
    result.source = source;
    app.pending = result.status === 'pending' ? result.pending : null;
    app.pendingAudio = app.pending ? receiptAudio : null;
    app.lastChangedCustomer = result.customerId || null;
    render(result.state);
    showReply(result);
    if (result.reminder && !app.demo) openWhatsApp(whatsapp(result.reminder, result.customerId));
    // A khata left open would hide what the next command did.
    if (!result.open && app.openCustomer && result.customerId !== app.openCustomer) closeSheet('custSheet');
    if (result.open) openCustomer(result.customerId);
    else if (app.openCustomer && result.customerId === app.openCustomer) openCustomer(app.openCustomer, { keepFocus: true });
    await new Promise((done) => speak(result.reply, done));
    if (session && session === app.shop) resumeShop();
    else if (!session && app.pending && app.usedVoice) startListening();
  } catch (err) {
    if (app.shop) stopShop();
    if (err instanceof TypeError || !navigator.onLine) {
      // No connection: keep the sentence on this phone and add it once we're back online.
      if (text) {
        app.queue.push(command);
        app.pending = null;
        store('khata.queue', app.queue);
        updateNet();
        showReply({ reply: `No internet. Saved on this phone: “${text}”. It will be added when you're back online (${app.queue.length} waiting).` }, 'error');
      } else {
        showReply({ reply: 'No internet. Please repeat the voice command once online.' }, 'error');
      }
    } else {
      showReply({ reply: `Something went wrong on the server (${err.message}). Try again.` }, 'error');
    }
  } finally {
    if (!app.listening) setMic('idle');
    if (!app.pending && navigator.onLine) flushQueue();
  }
}

// ---------- Speech in ----------
// Listening keeps going through short pauses, so slow speakers are not cut off.
// It stops after 2.5 s of silence, or when the shopkeeper taps Done.

const SILENCE_MS = 2500;
const ASR_NAMES = { 'wispr-flow': 'Wispr Flow', 'groq-whisper': 'Groq Whisper', sarvam: 'Sarvam' };
// Loudness above which a sound counts as speech (and at least 3x the room noise).
const SPEECH_LEVEL = 0.015;

// randomUUID exists only on HTTPS and localhost.
function newId() {
  return crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
}

function stopShop() {
  clearTimeout(app.shop?.timer);
  app.shop = null;
  if (app.shopButton) app.shopButton.textContent = tb('shopStart');
  if (app.shopStop) app.shopStop.hidden = true;
  if (app.shopItem) app.shopItem.textContent = tb('shopStart');
  if (app.listening || app.starting) {
    app.cancelled = true;
    app.recognition.abort();
  }
  app.micStream?.getTracks().forEach((track) => track.stop());
  app.micStream = null;
}

function resumeShop() {
  if (!app.shop) return;
  if (Date.now() - app.shop.lastSpeech >= 60000) return stopShop();
  clearTimeout(app.shop.timer);
  app.shop.timer = setTimeout(() => {
    if (window.speechSynthesis?.speaking) resumeShop();
    else startListening();
  }, 350);
}

function setupShop() {
  if (!app.recognition) return;
  app.shopButton = button(tb('shopStart'), () => {
    if (app.shop) return stopShop();
    if (app.listening || app.starting || window.speechSynthesis?.speaking) return;
    app.shop = { lastSpeech: Date.now() };
    app.shopButton.textContent = tb('shopStop');
    app.shopStop.hidden = false;
    startListening();
  }, 'btn');
  $('status').after(app.shopButton);
  app.shopStop = button(tb('shopStop'), stopShop, 'btn ghost-light');
  app.shopStop.hidden = true;
  $('listenCancel').after(app.shopStop);
  // The voice desk is hidden on phones, so Shop Mode also sits under More.
  const menu = document.querySelector?.('.more-list');
  if (menu) {
    const li = el('li', 'mobile-only');
    app.shopItem = button(tb('shopStart'), () => {
      app.shopButton.onclick();
      app.shopItem.textContent = tb(app.shop ? 'shopStop' : 'shopStart');
    }, 'more-item');
    li.append(app.shopItem);
    menu.prepend(li);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && app.shop) stopShop(); });
}

function setupRecognition() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    $('voiceNote').hidden = false;
    $('voiceNote').textContent = 'This browser has no speech recognition. Open the app in Chrome or Edge to speak, or use Type instead.';
    if (!navigator.mediaDevices?.getUserMedia) return null;
  }
  const rec = SR ? new SR() : {};
  rec.interimResults = true;
  rec.continuous = true;
  // Up to 3 guesses: the server picks the best reading and reads back when they disagree.
  rec.maxAlternatives = 3;

  let finals = [];
  let alternatives = [];
  let silence = null;
  const armSilence = () => { clearTimeout(silence); silence = setTimeout(() => rec.stop(), SILENCE_MS); };

  rec.onstart = () => {
    app.starting = false;
    if (app.cancelled) return rec.abort();
    finals = [];
    alternatives = [];
    app.micError = null;
    app.listening = true;
    setMic('listening');
    startRecording();
    armSilence();
  };
  rec.onresult = (e) => {
    // Rebuild from all results each time; some phones repeat earlier ones.
    finals = [];
    alternatives = [];
    let interim = '';
    for (let i = 0; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) {
        alternatives.push(Array.from(r, (alt) => alt.transcript.trim()).slice(1));
        finals.push(r[0].transcript.trim());
      }
      else interim += r[0].transcript;
    }
    const shown = [...finals, interim].join(' ').trim();
    $('heard').textContent = shown;
    $('listenText').textContent = shown;
    armSilence();
  };
  rec.onerror = (e) => {
    if (app.shop && !['no-speech', 'aborted'].includes(e.error)) stopShop();
    app.micError = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? tb('micBlocked') : null;
    // Some phones can't share the mic between recognition and recording.
    if (e.error === 'audio-capture') app.recordingOff = true;
  };
  // Phones, and browsers without recognition, only record; the server's speech
  // service writes the words. Phones cannot reliably do both at once.
  const native = SR && { start: rec.start?.bind(rec), stop: rec.stop?.bind(rec), abort: rec.abort?.bind(rec) };
  let recordOnly = false;
  let turn = 0;
  const endRecording = () => {
    if (!recordOnly) return;
    turn += 1;
    recordOnly = false;
    rec.onend();
  };
  rec.start = () => {
    recordOnly = app.serverAsr && (!native || matchMedia('(pointer: coarse)').matches);
    if (!recordOnly) {
      if (native) return native.start();
      app.starting = false;
      return showReply({ reply: $('voiceNote').textContent }, 'error');
    }
    // Made during the tap, or iPhones leave it suspended.
    app.audioCtx = app.audioCtx || new AudioContext();
    app.audioCtx.resume();
    const mine = ++turn;
    navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
      // Cancelled while the phone was still asking for the mic.
      if (mine !== turn) return stream.getTracks().forEach((track) => track.stop());
      app.micStream?.getTracks().forEach((track) => track.stop());
      app.micStream = stream;
      finals = [];
      alternatives = [];
      app.micError = null;
      app.starting = false;
      app.listening = true;
      setMic('listening');
      startRecording();
      // Nobody spoke at all.
      silence = setTimeout(endRecording, 7000);
    }).catch(() => {
      if (mine !== turn) return;
      app.micError = tb('micBlocked');
      if (app.shop) stopShop();
      endRecording();
    });
  };
  rec.stop = () => (recordOnly ? endRecording() : native?.stop());
  rec.abort = () => (recordOnly ? endRecording() : native?.abort());
  app.onLevel = (speaking) => {
    if (!recordOnly || !speaking) return;
    clearTimeout(silence);
    silence = setTimeout(endRecording, SILENCE_MS);
  };
  rec.onend = async () => {
    clearTimeout(silence);
    app.starting = false;
    app.listening = false;
    setMic('idle');
    const audio = await stopRecording();
    let wav = stopPcm();
    // Silence is not sent: speech services invent words for it.
    if (!app.heardSpeech && !finals.length) wav = null;
    if (app.cancelled) { app.cancelled = false; $('heard').textContent = ''; return; }
    const text = finals.join(' ').trim();
    if (app.shop) {
      if (!text && !wav) return resumeShop();
      if (/^(?:stop(?: shop mode)?|bas karo|बस करो|शॉप मोड बंद करो)[.!]?$/i.test(text)) return stopShop();
      if (text || wav) app.shop.lastSpeech = Date.now();
    }
    // Keep conflicts from earlier phrases too (e.g. the customer's name).
    const alts = alternatives.flatMap((choices, index) => choices.map((choice) =>
      finals.map((part, i) => i === index ? choice : part).join(' '))).slice(0, 4);
    // With a speech service on the server, the audio is sent even if the browser heard nothing.
    if (text || wav) send(text, true, audio, alts, 'browser', wav);
    else showReply({ reply: app.micError || t('noSpeech'), replyEn: app.micError ? null : (app.lang === 'en' ? null : pack('en').ui.noSpeech) }, 'error');
  };
  return rec;
}

// ---------- Voice receipts ----------
// While the browser recognises speech, we also record the same sentence, so it
// can be played back later if a customer disputes an entry.

// When the server has a speech service, the same speech is also
// captured as 16 kHz mono PCM and sent as WAV, the format that service takes.
const WAV_RATE = 16000;
const WAV_MAX_SECONDS = 30;

function startPcm(stream) {
  if (!app.serverAsr || !window.AudioContext) return;
  try {
    // Recorded at the device's own rate and reduced to 16 kHz afterwards:
    // some browsers refuse a microphone at a different rate.
    const ctx = app.audioCtx = app.audioCtx || new AudioContext();
    ctx.resume();
    const source = ctx.createMediaStreamSource(stream);
    const proc = ctx.createScriptProcessor(4096, 1, 1);
    const chunks = [];
    let samples = 0;
    let noise = 1;
    app.heardSpeech = false;
    proc.onaudioprocess = (e) => {
      if (samples >= ctx.sampleRate * WAV_MAX_SECONDS) return app.recognition.stop();
      const data = new Float32Array(e.inputBuffer.getChannelData(0));
      chunks.push(data);
      samples += data.length;
      const level = Math.sqrt(data.reduce((sum, x) => sum + x * x, 0) / data.length);
      noise = Math.min(noise, level);
      const speaking = level > Math.max(SPEECH_LEVEL, Math.min(noise * 3, 0.1));
      if (speaking) app.heardSpeech = true;
      app.onLevel?.(speaking);
    };
    source.connect(proc);
    proc.connect(ctx.destination);
    app.pcm = { ctx, source, proc, chunks, rate: ctx.sampleRate };
  } catch { app.pcm = null; }
}

function stopPcm() {
  const pcm = app.pcm;
  app.pcm = null;
  if (!pcm) return null;
  try { pcm.source.disconnect(); pcm.proc.disconnect(); } catch { /* already closed */ }
  const recorded = pcm.chunks.reduce((n, c) => n + c.length, 0);
  if (recorded < pcm.rate / 4) return null;
  const all = new Float32Array(recorded);
  pcm.chunks.reduce((at, c) => { all.set(c, at); return at + c.length; }, 0);
  const step = Math.max(1, pcm.rate / WAV_RATE);
  const total = Math.floor(recorded / step);
  const rate = Math.round(pcm.rate / step);
  // 16-bit PCM WAV, mono.
  const buf = new ArrayBuffer(44 + total * 2);
  const v = new DataView(buf);
  const str = (o, s) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + total * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, total * 2, true);
  let o = 44;
  for (let i = 0; i < total; i++, o += 2) {
    // Averaging each step is enough of a filter for speech.
    const from = Math.floor(i * step);
    const to = Math.max(from + 1, Math.floor((i + 1) * step));
    let sum = 0;
    for (let j = from; j < to; j++) sum += all[j];
    v.setInt16(o, Math.max(-1, Math.min(1, sum / (to - from))) * 0x7fff, true);
  }
  let bin = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:audio/wav;base64,${btoa(bin)}`;
}

async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia) return;
  try {
    app.micStream = app.micStream || await navigator.mediaDevices.getUserMedia({ audio: true });
    if (!app.listening) { stopShop(); return; }
    startPcm(app.micStream);
    if (app.recordingOff || !window.MediaRecorder) return;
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
  if (!app.recognition || app.listening || app.starting || window.speechSynthesis?.speaking) return;
  app.starting = true;
  app.cancelled = false;
  app.recognition.lang = langMeta().speech;
  $('listenText').textContent = '';
  try { app.recognition.start(); } catch { app.starting = false; stopShop(); }
}

function toggleMic() {
  if (!app.recognition) { openAdd(); return; }
  if (app.listening) app.recognition.stop();
  else startListening();
}

function setMic(mode) {
  $('mic').classList.toggle('busy', mode === 'busy');
  $('fab').classList.toggle('busy', mode === 'busy');
  const key = mode === 'listening' ? (app.pending ? 'answer' : 'listening') : 'idle';
  $('status').replaceChildren(biNode(key));
  $('listenStatus').replaceChildren(biNode(key));
  const wasOpen = !$('listen').hidden;
  $('listen').hidden = mode !== 'listening';
  if (mode === 'listening' && !wasOpen) { app.listenReturn = document.activeElement; $('listenDone').focus(); }
  if (mode !== 'listening' && wasOpen) app.listenReturn?.focus?.();
}

// ---------- Speech out ----------

function voiceFor(lang) {
  const voices = window.speechSynthesis?.getVoices() || [];
  const speech = langMeta(lang).speech;
  return voices.find((v) => v.lang === speech) || voices.find((v) => v.lang.toLowerCase().startsWith(lang)) || null;
}

function speak(text, onDone) {
  if (app.shop) {
    clearTimeout(app.shop.timer);
    if (app.listening || app.starting) { app.cancelled = true; app.recognition.abort(); }
  }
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

// ---------- Receipt slip ----------

function showReply(result, forced) {
  const slip = $('slip');
  const wrote = Boolean(result.transactionId) || (result.intent === 'limit' && result.status === 'done');
  const state = forced || (result.status === 'pending' ? 'ask' : wrote ? 'ok' : 'info');
  slip.dataset.state = state;

  // The stamp says what happened: written to the khata, or waiting for an answer.
  const stamp = $('stamp');
  const STAMPS = { ok: ['ok', 'check', 'saved'], ask: ['ask', 'mic', 'needsAnswer'] };
  stamp.hidden = !STAMPS[state];
  if (STAMPS[state]) {
    const [cls, ic, key] = STAMPS[state];
    stamp.className = `stamp ${cls}`;
    stamp.replaceChildren(icon(ic), document.createTextNode(tb(key)));
    void stamp.offsetWidth; // restart the stamp animation
    stamp.classList.add('show');
  }

  // When the server transcribed the speech with Wispr Flow, say so, quietly.
  const src = $('slipSource');
  src.hidden = !ASR_NAMES[result.heardBy];
  if (!src.hidden) src.replaceChildren(...(result.heardBy === 'wispr-flow' ? [el('span', 'flow-mark', 'Flow'), document.createTextNode(tb('fromFlow'))] : [el('span', 'flow-mark', ASR_NAMES[result.heardBy])]));

  $('reply').textContent = result.reply;
  $('replyEn').textContent = result.replyEn || '';
  $('replyEn').hidden = !result.replyEn;

  // Say why the app is asking instead of saving.
  const why = result.status === 'pending' && result.pending?.why;
  if (why) {
    const key = 'why' + why[0].toUpperCase() + why.slice(1);
    const known = ['whyDisagree', 'whyName', 'whyUnsure', 'whyLimit', 'whyLarge', 'whyDuplicate', 'whyCorrection'];
    $('why').textContent = tb(known.includes(key) ? key : 'whyConfirm');
  }
  $('why').hidden = !why;

  if (why && result.pending.heard) $('why').textContent += ` — ${result.pending.heard.map((h) => `“${h}”`).join(' / ')}`;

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
    links.append(link([icon('whatsapp'), 'WhatsApp'], whatsapp(result.reminder, result.customerId), 'wa'), link('SMS', result.reminder.sms));
  }
  if (result.notify) links.append(link([icon('whatsapp'), tb('notify')], whatsapp(result.notify, result.customerId), 'wa'));
  if (result.customerId && (result.notify || result.reminder)) links.append(link([icon('file'), tb('statement')], statementUrl(result.customerId)));
  if (result.bills) links.append(...billLinks(result.bills));
  if (result.receipt && result.transactionId) links.append(button([icon('play'), tb('receipt')], () => playReceipt(result.transactionId)));

  slip.setAttribute('data-open', '');
  if (state === 'error' && !reduceMotion()) {
    slip.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }], { duration: 280, easing: 'ease-out', composite: 'add' });
  }
}

function closeSlip() {
  $('slip').removeAttribute('data-open');
}

// The message plus a link to the customer's own statement page (with voice receipts).
// "Send the bill" opens the chat with the message ready. WhatsApp itself needs
// the final tap on send. If the browser blocks the new tab, a phone goes there
// directly and a computer keeps the button on screen.
function openWhatsApp(url) {
  const tab = window.open(url, '_blank');
  if (tab) tab.opener = null;
  else if (window.matchMedia('(pointer: coarse)').matches) location.assign(url);
}

// Without a connected WhatsApp number, each bill is one tap.
function billLinks(bills) {
  return bills.map((b) => {
    const a = link([icon('file'), `${b.name} · ${rupees(b.amount)}`], b.whatsapp, 'wa');
    a.addEventListener('click', () => a.classList.add('sent'));
    return a;
  });
}

function whatsapp(m, customerId) {
  const text = customerId ? `${m.message}\n🔗 ${statementUrl(customerId)}` : m.message;
  return `https://wa.me/${m.phone || ''}?text=${encodeURIComponent(text)}`;
}

// ---------- Ledgers ----------

// The name in the chosen language's script when we know it.
function localName(c) {
  if (app.lang.startsWith('en')) return '';
  const re = new RegExp(`[${langMeta().scriptRange}]`);
  return (c.aliases || []).find((a) => re.test(a)) || '';
}

function limitNode(c) {
  const used = Math.max(0, c.balance) / c.limit;
  const box = el('div', `limit${used > 1 ? ' over' : used >= 0.75 ? ' warn' : ''}`);
  const bar = el('div', 'limit-bar');
  bar.setAttribute('role', 'meter');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', String(c.limit));
  bar.setAttribute('aria-valuenow', String(Math.max(0, c.balance)));
  bar.setAttribute('aria-label', `${tb('limit')} ${rupees(c.limit)}`);
  const fill = el('i');
  fill.style.width = `${Math.min(100, Math.round(used * 100))}%`;
  bar.append(fill);
  const txt = used > 1 ? `${tb('limit')} ${rupees(c.limit)} · ${rupees(c.balance - c.limit)} ${tb('over')}` : `${tb('limit')} ${rupees(c.limit)}`;
  box.append(bar, el('span', '', txt));
  return box;
}

// Due date, what was taken and repaid, and the limit if one was set.
function khataSummary(c, st) {
  const box = el('div', 'ck-summary');
  const total = (type) => rupees(st.entries.filter((e) => e.type === type).reduce((n, e) => n + e.amount, 0));
  box.append(el('p', '', `${tb('udhaar')} ${total('credit')} · ${tb('paid')} ${total('payment')}`), dueNode(c));
  if (c.limit) box.append(limitNode(c));
  return box;
}

function tagsFor(c) {
  const tags = [];
  if (c.limit && c.balance > c.limit) tags.push(el('span', 'tag over', tb('overLimit')));
  return tags;
}

// The first letter as written (a whole Indic syllable where the browser can split one).
function avatar(c) {
  const first = window.Intl?.Segmenter ? [...new Intl.Segmenter().segment(c.name)][0]?.segment : c.name[0];
  const face = el('span', c.balance > 0 ? 'avatar' : 'avatar zero', (first || '').toUpperCase());
  face.setAttribute('aria-hidden', 'true');
  return face;
}

function remindButton(c) {
  const b = button(icon('bell'), (e) => { e.stopPropagation(); send(`remind ${c.name}`); }, 'remind-btn');
  b.setAttribute('aria-label', `${tb('remind')}: ${c.name}`);
  return b;
}

function render(state) {
  app.state = state;
  if (state.backup) store('khata.state', state);
  $('shop').textContent = state.shop;
  app.serverAsr = Boolean(state.voice?.server);
  if (app.serverAsr) $('voiceNote').hidden = true;
  // The ledger id is what WHATSAPP_OWNER_SPACE must hold to send bills itself.
  $('aiBadge').textContent = `Shop ID: ${state.space || '-'}. Speech: ${app.serverAsr ? `${ASR_NAMES[state.voice.server] || state.voice.server} on the server, browser speech as backup` : 'browser speech'}. Understanding: ${state.ai?.enabled ? `rules + AI fallback (${state.ai.model})` : 'built-in rules, no API key needed'}.`;
  $('sTotal').textContent = rupees(state.summary.total);
  $('custNames').replaceChildren(...state.customers.map((c) => { const o = el('option'); o.value = c.name; return o; }));
  renderAttention();
  renderCustomers();
  renderHistory();
}

const shortDate = (ts) => new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

// "Due 10 Jan", or how late it is.
function dueNode(c) {
  if (!(c.balance > 0) || !c.due) return el('span', 'limit');
  return c.lateDays
    ? el('span', 'limit over', `${tb('overdue')} · ${tb('days', { n: c.lateDays })} · ${shortDate(c.due)}`)
    : el('span', 'limit', `${tb('due')} ${shortDate(c.due)}`);
}

// Home: everyone who owes, in the order it falls due.
function renderAttention() {
  const box = $('attention');
  box.innerHTML = '';
  const rows = app.state.customers.filter((c) => c.balance > 0).sort((a, b) => (a.due - b.due) || (b.balance - a.balance));
  if (!rows.length) { box.append(el('li', 'empty', tb('nobodyDue'))); return; }
  for (const c of rows) {
    const li = el('li', 'cust-item');
    const row = button([], () => openCustomer(c.id), 'row cust');
    const main = el('span', 'row-main');
    const name = el('span', 'row-name', c.name);
    const alias = localName(c);
    if (alias) name.append(el('span', 'row-alias', alias));
    main.append(name, dueNode(c));
    row.append(avatar(c), main, el('span', 'row-amt cr', rupees(c.balance)));
    li.append(row, remindButton(c));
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
    const li = el('li', 'cust-item');
    const row = button([], () => openCustomer(c.id), 'row cust');
    const grid = el('span', 'row-main cust-row-grid');
    const who = el('span', '');
    const name = el('span', 'row-name', c.name);
    const alias = localName(c);
    if (alias) name.append(el('span', 'row-alias', alias));
    who.append(name);
    const tags = tagsFor(c);
    if (tags.length) { const meta = el('span', 'row-meta'); meta.append(...tags); who.append(meta); }
    const amt = el('span', c.balance > 0 ? 'row-amt cr' : 'row-amt zero', c.balance > 0 ? rupees(c.balance) : tb('clear'));
    const when = dueNode(c);
    if (c.limit) when.append(limitNode(c));
    grid.append(who, when, amt);
    row.append(avatar(c), grid);
    li.append(row, c.balance > 0 ? remindButton(c) : el('span', 'remind-btn-space'));
    if (c.id === app.lastChangedCustomer) li.classList.add('changed');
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

function entryRow(tx, label, onEdit) {
  const row = el('div', 'entry');
  const who = el('div', 'who');
  who.append(el('span', 'row-name', label + (tx.cancelled ? ' (cancelled)' : tx.superseded ? ' (replaced)' : tx.replaces ? ' (correction)' : '')));
  // The customer's answer from their statement link (whoever holds the link).
  if (tx.response) who.append(el('small', tx.response === 'dispute' ? 'cr' : 'pd', tx.response === 'dispute' ? tb('disputed') : tb('looksRight')));
  who.append(el('small', '', new Date(tx.ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })));
  // Inside one customer's khata: what was still owed after this entry.
  if (tx.balance !== undefined) who.append(el('small', '', `${tb('balanceDue')} ${rupees(tx.balance)}`));
  if (tx.partial) who.append(el('small', 'pd', tb('partPaid')));
  row.append(who);
  row.append(el('span', 'num cr', tx.type === 'credit' ? rupees(tx.amount) : ''));
  row.append(el('span', 'num pd', tx.type === 'payment' ? rupees(tx.amount) : ''));
  if (tx.audio) {
    const play = button(icon('play'), () => playReceipt(tx.id), 'play');
    play.setAttribute('aria-label', `${tb('receipt')}: ${label} ${rupees(tx.amount)}`);
    row.append(play);
  } else row.append(el('span'));
  if (onEdit) {
    who.tabIndex = 0;
    who.setAttribute('role', 'button');
    who.classList.add('editable');
    who.onclick = onEdit;
    who.onkeydown = (e) => { if (e.key === 'Enter') onEdit(); };
  }
  return row;
}

// History: a day book with udhaar and jama columns.
function renderHistory() {
  const box = $('history');
  box.innerHTML = '';
  const txs = app.state.transactions.filter((tx) => app.dayFilter === 'all' || tx.type === app.dayFilter);
  if (!txs.length) { box.append(el('p', 'empty', tb('empty'))); return; }
  let lastDay = null;
  for (const tx of txs) {
    const day = dayLabel(tx.ts);
    if (day !== lastDay) { box.append(el('div', 'day', day)); lastDay = day; }
    box.append(entryRow(tx, tx.name));
  }
}

// ---------- Dialogs: language, customer khata, add entry ----------

let dialogReturn = null;

function openSheet(id, focusEl) {
  dialogReturn = document.activeElement;
  const wrap = $(id);
  wrap.hidden = false;
  (focusEl || wrap.querySelector('input, button'))?.focus();
}

function closeSheet(id) {
  $(id).hidden = true;
  if (id === 'custSheet') app.openCustomer = null;
  dialogReturn?.focus?.();
}

function trapFocus(e) {
  const wrap = $$('.sheet-wrap').find((w) => !w.hidden);
  if (!wrap || e.key !== 'Tab') return;
  const items = [...wrap.querySelectorAll('button, a[href], input')].filter((x) => !x.disabled && x.offsetParent !== null);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

async function openCustomer(id, { keepFocus = false } = {}) {
  app.openCustomer = id;
  app.editingLimit = false;
  let st;
  try {
    st = await api(`/api/customer?c=${encodeURIComponent(id)}`);
  } catch {
    return;
  }
  const c = app.state.customers.find((x) => x.id === id) || { ...st.customer, balance: st.balance, limit: st.limit, overdueDays: st.overdueDays };
  $('ckName').textContent = c.name;
  $('ckAlias').textContent = localName(c);
  const due = $('ckDue');
  due.className = c.balance > 0 ? 'ck-amt' : 'ck-amt zero';
  due.textContent = c.balance > 0 ? rupees(c.balance) : tb('clear');
  $('ckLimit').replaceWith(Object.assign(khataSummary(c, st), { id: 'ckLimit' }));
  renderCustomerActions(c);
  const entries = $('ckEntries');
  entries.innerHTML = '';
  if (!st.entries.length) entries.append(el('p', 'empty', tb('empty')));
  for (const e of [...st.entries].reverse()) {
    const date = new Date(e.ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    entries.append(entryRow(e, date, () => { closeSheet('custSheet'); openAdd(c.name, e); }));
  }
  if (!keepFocus || $('custSheet').hidden) openSheet('custSheet', $('custSheet').querySelector('[data-close]'));
}

function renderCustomerActions(c) {
  const box = $('ckActions');
  box.innerHTML = '';
  if (app.editingLimit) {
    const form = el('form', 'limit-form');
    const input = el('input');
    Object.assign(input, { type: 'number', min: '100', step: '100', inputMode: 'numeric', value: String(c.limit || '') });
    input.setAttribute('aria-label', `${tb('setLimit')}: ${c.name}`);
    const save = el('button', 'btn primary');
    save.type = 'submit';
    save.append(icon('check'), biNode('save'));
    form.append(input, save);
    form.onsubmit = (e) => {
      e.preventDefault();
      const amount = Math.round(Number(input.value));
      app.editingLimit = false;
      // Goes through the same pipeline as speech, so the reply is spoken too.
      if (amount > 0) send(`${c.name} limit ${amount}`); else renderCustomerActions(c);
    };
    box.append(form);
    setTimeout(() => input.focus(), 0);
    return;
  }
  const add = button([icon('plus'), biNode('addEntry')], () => { closeSheet('custSheet'); openAdd(c.name); }, 'btn primary');
  box.append(add);
  if (c.balance > 0) box.append(button([icon('bell'), biNode('remind')], () => send(`remind ${c.name}`), 'btn'));
  box.append(link([icon('file'), biNode('statement')], statementUrl(c.id), 'btn'));
  box.append(button([icon('gauge'), biNode('setLimit')], () => { app.editingLimit = true; renderCustomerActions(c); }, 'btn'));
}

// Also edits one existing entry (`entry`), where the name cannot change.
function openAdd(name = '', entry = null) {
  app.editing = entry;
  $('addName').value = name;
  $('addName').readOnly = Boolean(entry);
  $('addAmount').value = entry ? entry.amount : '';
  $('voidBtn').hidden = !entry;
  setAddKind(entry ? entry.type : 'credit');
  openSheet('addSheet', name ? $('addAmount') : $('addName'));
}

async function amendEntry(change) {
  const id = app.editing.id;
  const customer = app.state.customers.find((c) => c.name === $('addName').value);
  closeSheet('addSheet');
  try {
    render((await api('/api/entry', { id, ...change })).state);
  } catch {
    return; // api() already showed the connection problem
  }
  app.pending = null;
  if (customer) openCustomer(customer.id);
}

function setAddKind(kind) {
  app.addKind = kind;
  for (const b of $$('.kind-btn')) b.setAttribute('aria-checked', String(b.dataset.kind === kind));
}

// ---------- Language ----------

function applyI18n() {
  document.documentElement.lang = app.lang;
  for (const e of $$('[data-i18n]')) if (pack('en').ui[e.dataset.i18n]) e.replaceChildren(biNode(e.dataset.i18n));
  for (const e of $$('[data-i18n-ph]')) e.placeholder = tb(e.dataset.i18nPh);
  const meta = langMeta();
  $('langPillText').textContent = meta.name;
  $('langPill').setAttribute('aria-label', `${tb('changeLang')}: ${meta.english}`);
  for (const e of $$('[aria-label="Speak"], [data-speak-label]')) { e.dataset.speakLabel = '1'; e.setAttribute('aria-label', tb('speak')); }
  updateDemoButtons();
  if (app.shopButton) app.shopButton.textContent = tb(app.shop ? 'shopStop' : 'shopStart');
  if (app.shopStop) app.shopStop.textContent = tb('shopStop');
}

async function setLang(code) {
  if (!I18N.list.some((l) => l.code === code)) code = 'en';
  try { await loadPack(code); } catch { code = 'en'; }
  if (code !== app.lang) app.pending = null;
  app.lang = code;
  store('khata.lang', code);
  useScriptFont(code);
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
    const native = el('span', 'native', l.name);
    native.lang = l.code;
    card.append(native, el('span', 'eng', l.code === 'en' ? 'Default' : l.english), el('span', 'sample', `“${l.sample}”`));
    card.onclick = () => onPick(l.code);
    box.append(card);
  }
}

function openLangSheet() {
  langCards($('sheetLangs'), async (code) => { closeSheet('langSheet'); await setLang(code); });
  openSheet('langSheet', $('sheetLangs').querySelector('[aria-checked="true"]'));
}

function renderExamples() {
  const box = $('examples');
  box.innerHTML = '';
  for (const ex of (pack().examples || []).slice(0, isDesktop() ? 6 : 3)) {
    const li = el('li');
    const b = button(ex, () => send(ex));
    b.lang = app.lang;
    li.append(b);
    box.append(li);
  }
}

// ---------- Views (phone tabs; no animation: they are used all day) ----------

function currentView() {
  return $('app').dataset.view;
}

function showView(name) {
  if (!['home', 'customers', 'history', 'more'].includes(name)) name = 'home';
  $('app').dataset.view = name;
  for (const tab of $$('.tab')) {
    if (tab.dataset.go === name) tab.setAttribute('aria-current', 'page'); else tab.removeAttribute('aria-current');
  }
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
    $('onboard').querySelector(`[data-step="${step}"] button`)?.focus();
  },
  renderSlide() {
    const slides = pack().tour || pack('en').tour;
    const [, title, desc, eg] = slides[this.slide];
    const card = el('div', 'tour-card');
    card.append(el('p', 'tour-step', `${this.slide + 1} / ${slides.length}`), el('h3', '', title), el('p', '', desc), el('span', 'eg', eg));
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
    ? `Offline. You can still read the khata${n ? `; ${n} entr${n === 1 ? 'y is' : 'ies are'} waiting to be added` : ''}.`
    : `Adding ${n} saved entr${n === 1 ? 'y' : 'ies'}…`;
}

async function flushQueue() {
  if (!app.queue.length || app.flushing || !navigator.onLine) return;
  app.flushing = true;
  try {
    while (app.queue.length && !app.pending) {
      const item = app.queue[0];
      if (!item.pending?.commandId) {
        item.pending = { commandId: newId(), question: null };
        store('khata.queue', app.queue);
      }
      const result = await api('/api/command', item);
      app.queue.shift();
      store('khata.queue', app.queue);
      render(result.state);
      showReply(result);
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
  { lang: 'hi', say: 'Sabko bill bhejo', cap: 'Bills for everyone who owes: it asks first' },
  { lang: 'hi', say: 'nahi', cap: 'Nothing goes out without a yes' },
  { lang: 'te', say: 'రమేష్ బాకీ ఎంత?', cap: 'Same ledger, now in Telugu' },
  { lang: 'kn', say: 'ಸುನೀತಾ 300 ಉದ್ರಿ ತಗೊಂಡ', cap: 'And in Kannada' },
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
  const startLang = app.lang;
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
    cap.textContent = run.stop ? 'Demo stopped.' : 'That was the whole flow. Now tap Speak and say something yourself.';
  } catch (err) {
    cap.textContent = `Demo stopped: ${err.message}`;
  }
  app.demo = null;
  await setLang(startLang);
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
  if (!confirm('Reset the ledger to the demo customers? Entries you added will be removed.')) return;
  const result = await api('/api/reset', {});
  app.pending = null;
  closeSlip();
  render(result.state);
}

function bindActions() {
  const actions = {
    demo: runDemo,
    lang: openLangSheet,
    add: () => openAdd(),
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
  for (const b of $$('[data-filter]')) {
    b.addEventListener('click', () => {
      app.dayFilter = b.dataset.filter;
      for (const x of $$('[data-filter]')) x.setAttribute('aria-checked', String(x === b));
      renderHistory();
    });
  }
  for (const b of $$('[data-close]')) b.addEventListener('click', () => closeSheet(b.closest('.sheet-wrap').id));
  for (const w of $$('.sheet-wrap')) w.addEventListener('click', (e) => { if (e.target === w) closeSheet(w.id); });
  for (const b of $$('.kind-btn')) b.addEventListener('click', () => setAddKind(b.dataset.kind));

  $('upiBtn').onclick = () => {
    $('upiVpa').value = app.state.pay?.vpa || '';
    $('upiPhone').value = app.state.pay?.phone || '';
    $('upiDay').value = app.state.collectionDay;
    openSheet('upiSheet', $('upiVpa'));
  };
  $('upiForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/shop', { vpa: $('upiVpa').value, phone: $('upiPhone').value, collectionDay: Number($('upiDay').value) });
      render(res.state);
      if (res.ok) closeSheet('upiSheet');
    } catch { /* api() already showed the connection problem */ }
  };
  $('addForm').onsubmit = (e) => {
    e.preventDefault();
    const name = $('addName').value.trim();
    const amount = Math.round(Number($('addAmount').value));
    if (!name || !(amount > 0)) return;
    if (app.editing) return amendEntry({ amount, type: app.addKind });
    closeSheet('addSheet');
    send(app.addKind === 'credit' ? `${name} took ${amount} on credit` : `${name} paid ${amount}`);
  };

  $('voidBtn').onclick = () => { if (confirm('Cancel this entry? It stays in the history, marked cancelled.')) amendEntry({ cancel: true }); };
  $('mic').onclick = toggleMic;
  $('fab').onclick = toggleMic;
  $('typeBtn').onclick = () => openAdd();
  // Typed or dictated (Wispr Flow) sentences take the same path as speech.
  $('cmdForm').onsubmit = (e) => {
    e.preventDefault();
    const text = $('cmd').value.trim();
    if (!text || app.listening) return;
    stopShop();
    $('cmd').value = '';
    send(text);
  };
  // A customer may have answered while the shopkeeper was elsewhere.
  window.addEventListener('focus', async () => { try { render(await api('/api/state')); } catch { /* offline */ } });
  $('slipClose').onclick = closeSlip;
  $('listenDone').onclick = () => app.recognition?.stop();
  $('listenCancel').onclick = stopShop;
  $('langPill').onclick = openLangSheet;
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
    trapFocus(e);
    if (e.key === 'Escape') {
      const open = $$('.sheet-wrap').find((w) => !w.hidden);
      if (open) closeSheet(open.id);
      else if (app.listening || app.shop) stopShop();
      else closeSlip();
    }
    if (e.code === 'Space' && document.activeElement === document.body && $('onboard').hidden) { e.preventDefault(); toggleMic(); }
  });
  window.addEventListener('hashchange', () => showView(location.hash.slice(1)));
  window.matchMedia('(min-width: 960px)').addEventListener('change', renderExamples);
  window.speechSynthesis?.addEventListener?.('voiceschanged', () => updateVoiceNote(voiceFor(app.lang)));
  window.addEventListener('online', () => { updateNet(); flushQueue(); });
  window.addEventListener('offline', updateNet);
}

async function init() {
  await loadLangs();
  try { await loadPack('en'); } catch { /* offline with nothing cached */ }
  if (!I18N.list.some((l) => l.code === app.lang)) app.lang = 'en';
  try { await loadPack(app.lang); } catch { app.lang = 'en'; }
  useScriptFont(app.lang);
  app.recognition = setupRecognition();
  setupShop();
  bindActions();
  applyI18n();
  renderExamples();
  setMic('idle');
  showView(location.hash.slice(1) || 'home');
  updateNet();
  // ?demo: the stage link. Skips onboarding and plays the guided demo.
  const demoLink = new URLSearchParams(location.search).has('demo');
  if (demoLink) store('khata.onboarded', true);
  if (!store('khata.onboarded')) onboarding.open('welcome');

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

  try {
    let state = await api('/api/state');
    // The server lost this ledger (a new serverless instance, a wiped disk)?
    // Hand back the copy this browser kept.
    const saved = store('khata.state');
    if (state.fresh && (saved?.backup?.pay?.vpa || saved?.backup?.pay?.phone || saved?.backup?.transactions?.some((tx) => !String(tx.id).startsWith('seed-')))) {
      const back = await api('/api/restore', saved.backup).catch(() => null);
      if (back?.ok) state = back.state;
    }
    render(state);
    flushQueue();
    if (demoLink) { history.replaceState(null, '', location.pathname + location.hash); runDemo(); }
  } catch {
    // Offline at start-up: show the last khata this phone saw.
    const saved = store('khata.state');
    if (saved) render(saved);
    showReply({ reply: 'Offline. Showing the last khata saved on this phone.' }, 'error');
  }
}

init();
