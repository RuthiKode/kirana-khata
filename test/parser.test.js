const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');

// Each run uses a throwaway data folder so tests never touch the real khata.
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'khata-test-'));
delete process.env.ANTHROPIC_API_KEY;

const { parse } = require('../src/parser');
const { parseAmount } = require('../src/numbers');
const { normalize, skeleton } = require('../src/translit');
const engine = require('../src/engine');
const store = require('../src/store');

test('transliteration lines up names across scripts', () => {
  assert.strictEqual(skeleton('Ramesh'), skeleton('रमेश'));
  assert.strictEqual(skeleton('Ramesh'), skeleton('రమేష్'));
  assert.strictEqual(skeleton('Lakshmi'), skeleton('लक्ष्मी'));
  assert.strictEqual(normalize('उधार'), 'udhar');
});

test('amounts: digits and number words', () => {
  const amt = (s) => parseAmount(normalize(s).split(' '));
  assert.strictEqual(amt('200'), 200);
  assert.strictEqual(amt('₹2,000'), 2000);
  assert.strictEqual(amt('do sau'), 200);
  assert.strictEqual(amt('rendu vandalu'), 200);
  assert.strictEqual(amt('iru nooru'), 200);
  assert.strictEqual(amt('இருநூறு'), 200);
  assert.strictEqual(amt('two hundred fifty'), 250);
  assert.strictEqual(amt('paanch hazaar'), 5000);
  assert.strictEqual(amt('kuch nahi'), null);
  assert.strictEqual(amt('do sau'), 200);
  assert.strictEqual(amt('200 ka udhaar likh do'), 200);
  assert.strictEqual(amt('likh do 200'), 200);
  assert.strictEqual(amt('kar do'), null);
  assert.strictEqual(amt('Ramesh ka hisaab likh do'), null);
  assert.strictEqual(amt('तीन सौ'), 300);
  assert.strictEqual(amt('दो सौ रुपये'), 200);
  assert.strictEqual(amt('sat sau'), 700);
});

test('intents in Hinglish, Devanagari, Telugu and English', () => {
  const cases = [
    ['Ramesh ne 200 udhaar liye', 'credit'],
    ['रमेश ने 200 उधार लिए', 'credit'],
    ['Ramesh ko 200 udhaar diye', 'credit'],
    ['Sunita ne 500 diye', 'payment'],
    ['सुनीता ने 500 दिए', 'payment'],
    ['రమేష్ 200 అప్పు తీసుకున్నాడు', 'credit'],
    ['సునీత 500 ఇచ్చింది', 'payment'],
    ['Ramesh ka kitna baaki hai?', 'balance'],
    ['రమేష్ బాకీ ఎంత?', 'balance'],
    ['Is hafte kisse paisa lena hai?', 'dues'],
    ['ఎవరు ఎక్కువ బాకీ ఉన్నారు', 'dues'],
    ['Ramesh ko yaad dilao', 'remind'],
    ['आज का हिसाब', 'summary'],
    ['ఈరోజు లెక్క', 'summary'],
    ['wapas karo', 'undo'],
    ['Abdul took 300 on credit', 'credit'],
    ['Abdul paid 100', 'payment'],
  ];
  for (const [text, intent] of cases) assert.strictEqual(parse(text).intent, intent, text);
});

test('credit updates the balance and speaks it back', async () => {
  store.reset();
  const before = store.balanceOf('c1');
  const res = await engine.handle('Ramesh ne 200 udhaar liye', 'hi');
  assert.strictEqual(res.status, 'done');
  assert.strictEqual(store.balanceOf('c1'), before + 200);
  assert.match(res.reply, /उधार/);
});

test('Telugu credit finds the same customer', async () => {
  store.reset();
  const res = await engine.handle('రమేష్ 300 అప్పు తీసుకున్నాడు', 'te');
  assert.strictEqual(res.customerId, 'c1');
  assert.strictEqual(store.balanceOf('c1'), 750);
});

test('two customers with the same first name: ask which one', async () => {
  store.reset();
  const first = await engine.handle('Anil ne 100 udhaar liye', 'hi');
  assert.strictEqual(first.status, 'pending');
  assert.strictEqual(first.pending.type, 'choose');
  const second = await engine.handle('Sharma', 'hi', first.pending);
  assert.strictEqual(second.customerId, 'c6');
});

test('large amounts need a spoken yes', async () => {
  store.reset();
  const first = await engine.handle('Abdul ne 15000 udhaar liye', 'hi');
  assert.strictEqual(first.pending.type, 'confirm');
  const no = await engine.handle('nahi', 'hi', first.pending);
  assert.strictEqual(no.status, 'done');
  assert.strictEqual(store.balanceOf('c3'), 300);
  const yes = await engine.handle('haan', 'hi', first.pending);
  assert.strictEqual(yes.status, 'done');
  assert.strictEqual(store.balanceOf('c3'), 15300);
});

test('unknown name offers to add a new customer', async () => {
  store.reset();
  const first = await engine.handle('Ravi ne 250 udhaar liye', 'hi');
  assert.strictEqual(first.pending.type, 'new');
  const yes = await engine.handle('haan', 'hi', first.pending);
  assert.strictEqual(yes.status, 'done');
  assert.ok(store.customers().some((c) => c.name === 'Ravi'));
});

test('undo removes the last entry only', async () => {
  store.reset();
  await engine.handle('Sunita ne 100 diye', 'hi');
  assert.strictEqual(store.balanceOf('c2'), 600);
  await engine.handle('wapas karo', 'hi');
  assert.strictEqual(store.balanceOf('c2'), 700);
  const none = await engine.handle('undo', 'en');
  assert.strictEqual(none.reply, 'Nothing to undo.');
});

test('reminder gives WhatsApp and SMS links', async () => {
  store.reset();
  const res = await engine.handle('Lakshmi ko yaad dilao', 'hi');
  assert.match(res.reminder.whatsapp, /^https:\/\/wa\.me\//);
  assert.match(decodeURIComponent(res.reminder.whatsapp), /850/);
});

test('garbled speech is not saved', async () => {
  store.reset();
  const count = store.load().transactions.length;
  const res = await engine.handle('hmm hello', 'hi');
  assert.strictEqual(res.intent, 'help'); // a greeting gets examples
  assert.strictEqual(store.load().transactions.length, count);
});

test('Marathi, Tamil and Bengali examples from the app', async () => {
  const cases = [
    ['रमेशने 200 उधार घेतले', 'credit', 'mr'],
    ['सुनीताने 500 दिले', 'payment', 'mr'],
    ['ரமேஷ் 200 கடன் வாங்கினார்', 'credit', 'ta'],
    ['சுனிதா 500 கொடுத்தார்', 'payment', 'ta'],
    ['রমেশ 200 টাকা ধার নিল', 'credit', 'bn'],
    ['সুনীতা 500 টাকা দিল', 'payment', 'bn'],
  ];
  for (const [text, intent, lang] of cases) {
    store.reset();
    const res = await engine.handle(text, lang);
    assert.strictEqual(res.intent, intent, text);
    assert.strictEqual(res.status, 'done', `${text} -> ${res.reply}`);
  }
  for (const [text, lang] of [['रमेशचे किती बाकी आहेत?', 'mr'], ['ரமேஷ் பாக்கி எவ்வளவு?', 'ta'], ['রমেশের কত বাকি?', 'bn']]) {
    const res = await engine.handle(text, lang);
    assert.strictEqual(res.intent, 'balance', text);
    assert.strictEqual(res.customerId, 'c1', text);
  }
  assert.strictEqual(parse('ইন্দ্র').intent, 'unknown');
  assert.strictEqual(parse('இன்றைய கணக்கு').intent, 'summary');
  assert.strictEqual(parse('আজকের হিসাব').intent, 'summary');
});

test('customer confirmation message is ready to send after each entry', async () => {
  store.reset();
  const res = await engine.handle('Ramesh ne 200 udhaar liye', 'hi');
  const msg = decodeURIComponent(res.notify.whatsapp.split('text=')[1]);
  assert.match(msg, /₹200/);
  assert.match(msg, /₹650/);
  assert.match(msg, /Kirana Khata/);
  const te = await engine.handle('సునీత 500 ఇచ్చింది', 'te');
  assert.match(decodeURIComponent(te.notify.whatsapp), /ధన్యవాదాలు/);
});

test('voice receipts are stored, served and removed with undo', async () => {
  store.reset();
  const { server } = require('../server');
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}`;
  try {
    const fakeClip = Buffer.from('fake-opus-bytes').toString('base64');
    const res = await fetch(`${base}/api/command`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'Abdul ne 120 udhaar liye', lang: 'hi', audio: `data:audio/webm;codecs=opus;base64,${fakeClip}` }),
    }).then((r) => r.json());
    assert.strictEqual(res.receipt, true);
    const clip = await fetch(`${base}/api/audio?id=${res.transactionId}`);
    assert.strictEqual(clip.status, 200);
    assert.strictEqual(clip.headers.get('content-type'), 'audio/webm');
    assert.strictEqual(Buffer.from(await clip.arrayBuffer()).toString(), 'fake-opus-bytes');

    // Not audio, or no such entry: refused.
    assert.strictEqual(store.attachAudio(res.transactionId, 'data:text/html;base64,PGgxPg=='), false);
    assert.strictEqual((await fetch(`${base}/api/audio?id=../../etc/passwd`)).status, 404);

    await engine.handle('wapas karo', 'hi');
    assert.strictEqual((await fetch(`${base}/api/audio?id=${res.transactionId}`)).status, 404);
  } finally {
    server.close();
  }
});

test('a name that ends like a suffix still matches (Abdulla -> Abdul)', async () => {
  store.reset();
  const res = await engine.handle('अब्दुल्ला 300 उधार', 'hi');
  assert.strictEqual(res.status, 'done', res.reply);
  assert.strictEqual(res.customerId, 'c3');
});

test('fractional Hindi amounts (found by the accuracy bench)', () => {
  const amt = (s) => parseAmount(normalize(s).split(' '));
  assert.strictEqual(amt('ढाई सौ'), 250);
  assert.strictEqual(amt('डेढ़ हजार'), 1500);
  assert.strictEqual(amt('साढ़े तीन सौ'), 350);
  assert.strictEqual(amt('सवा सौ'), 125);
  assert.strictEqual(amt('पौने दो सौ'), 175);
  assert.strictEqual(amt('ढाई'), null);
});

test('payment words that used to fall back to udhaar', () => {
  assert.strictEqual(parse('సునీత గారు 1000 రూపాయలు ఇచ్చారు').intent, 'payment');
  assert.strictEqual(parse('Received 2000 from Lakshmi').intent, 'payment');
  assert.strictEqual(parse('got 500 from Ramesh').intent, 'payment');
});
