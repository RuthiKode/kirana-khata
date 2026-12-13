const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'khata-assistant-'));
delete process.env.ANTHROPIC_API_KEY;
const { handle } = require('../src/engine');
const store = require('../src/store');
const { inspect } = require('../src/safety');
const { parse } = require('../src/parser');
const say = (text, question, commandId = crypto.randomUUID(), alts = []) =>
  handle(text, 'en', { question, commandId }, { alts });

test.beforeEach(() => store.reset());

test('conflicts in customer, intent or amount and mixed actions never auto-save', async () => {
  for (const alt of ['Sunita took 200 on credit', 'Ramesh paid 200', 'Ramesh took 250 on credit']) {
    const ask = await say('Ramesh took 200 on credit', null, undefined, [alt]);
    assert.equal(ask.pending.reason, 'readback');
    assert.ok((await say('yes', ask.pending, undefined, ['no'])).pending);
  }
  for (const text of ['Ramesh ne 200 udhaar liye aur 100 diye', 'Ramesh 500 400 udhaar',
    'Ramesh 200 credit or payment', 'Ramesh 500 ka saman diya usne 600 cash diye',
    'Ramesh 500 ka saman diya usne 200 cash diye Sunita 50']) {
    assert.equal((await say(text)).transactionId, undefined, text);
  }
  assert.equal(store.summary().entries, 0);
});

test('ambiguous customer answers and tampered confirmations cannot write', async () => {
  const ask = await say('Anil 100 udhaar');
  assert.ok((await say('Sharma', ask.pending, undefined, ['Kumar'])).pending);
  ask.pending.action.amount = 999;
  await say('Sharma', ask.pending);
  assert.equal(store.summary().entries, 0);
});

test('purchase minus cash is deterministic, previewed, cancellable and saved once', async () => {
  const text = 'Ramesh ko 500 ka samaan diya, usne 200 cash diye, baaki udhaar';
  assert.deepEqual(inspect(parse(text)).compound, { purchase: 500, cash: 200, credit: 300 });
  const ask = await say(text);
  assert.match(ask.reply, /500.*200.*300.*750/);
  await say('no', ask.pending);
  await say('yes', ask.pending);
  assert.equal(store.balanceOf('c1'), 450);
  const hindi = await say('रमेश को ५०० का सामान दिया उसने २०० कैश दिए बाकी उधार');
  assert.equal(hindi.pending.reason, 'compound');
  await Promise.all([say('haan', hindi.pending, 'confirm'), say('haan', hindi.pending, 'confirm')]);
  assert.equal(store.balanceOf('c1'), 750);
  assert.equal(store.summary().entries, 1);
});

test('linked corrections retain originals and keep totals accurate across restore and undo', async () => {
  const saved = await say('Ramesh 500 udhaar');
  const edit = await say('Nahi, 500 nahi, 350 tha');
  assert.equal(store.balanceOf('c1'), 950);
  const fixed = await say('yes', edit.pending);
  assert.equal(store.load().transactions.at(-1).replaces, saved.transactionId);
  const move = await say('Galti se Ramesh bola, Suresh pe daalo');
  const confirm = await say('yes', move.pending);
  assert.equal(confirm.pending.reason, 'correction');
  assert.equal(store.balanceOf('c1'), 800);
  const moved = await say('yes', confirm.pending);
  assert.equal(store.load().transactions.at(-1).replaces, fixed.transactionId);
  assert.equal((await say('Usko reminder bhejo')).customerId, moved.customerId);
  store.restore(store.backup());
  assert.equal(store.balanceOf('c1'), 450);
  assert.equal(store.balanceOf(moved.customerId), 350);
  assert.equal(store.summary().credit, 350);
  assert.equal(store.summary().collected, 0);
  assert.equal(store.statementFor('c1').balance, 450);
  await say('undo');
  assert.equal(store.balanceOf('c1'), 800);
  assert.equal(store.balanceOf(moved.customerId), 0);
});

test('context expires, stays in its ledger and resolves payment and reminder references', async (t) => {
  await say('Sunita paid 120');
  assert.match((await say('Usne kitna diya?')).reply, /120/);
  assert.ok((await say('Usko reminder bhejo')).reminder);
  await store.inSpace('other123', async () => assert.equal((await say('Usko reminder bhejo')).reminder, undefined));
  const ask = await say('Nahi 120 nahi 150 tha');
  const later = Date.now() + 121000;
  t.mock.method(Date, 'now', () => later);
  await say('yes', ask.pending);
  assert.equal(store.summary().collected, 120);
  assert.equal((await say('Usko reminder bhejo')).reminder, undefined);
  assert.equal((await say('Nahi 120 nahi 150 tha')).pending, undefined);
});

test('pending amount correction edits only a preview', async () => {
  const ask = await say('Ramesh 500');
  const edit = await say('Nahi, 500 nahi, 350 tha', ask.pending);
  assert.equal(edit.pending.action.amount, 350);
  assert.equal(store.summary().entries, 0);
  await say('yes', edit.pending);
  assert.equal(store.summary().credit, 350);
});

test('independent repetitions ask, retry IDs survive concurrent calls, restart and backup', async () => {
  const send = () => say('Ramesh 200 udhaar', null, 'same-id');
  const [a, b] = await Promise.all([send(), send()]);
  assert.equal(a.transactionId, b.transactionId);
  assert.equal(store.balanceOf('c1'), 650);
  const script = "require('./src/engine').handle('Ramesh 200 udhaar','en',{commandId:'same-id'}).then(r=>console.log(r.transactionId))";
  const replay = execFileSync(process.execPath, ['-e', script], { cwd: path.join(__dirname, '..'), encoding: 'utf8' });
  assert.equal(replay.trim(), a.transactionId);
  const ask = await say('Ramesh took 200 on credit');
  assert.equal(ask.pending.reason, 'duplicate');
  await say('yes', ask.pending);
  assert.equal(store.balanceOf('c1'), 850);
  store.restore(store.backup());
  await send();
  assert.equal(store.balanceOf('c1'), 850);
});

test('day closing includes net, total and the oldest unpaid balances', async () => {
  store.load().transactions[0].ts -= 20 * 86400000;
  await say('Sunita paid 130');
  await say('Abdul 200 udhaar');
  for (const text of ['Dukaan band karo', 'aaj ka hisaab batao']) {
    assert.match((await say(text)).reply, /200.*130.*3,210.*70.*Ramesh.*450/);
  }
});

// Run the actual browser handlers with a fake mic and controlled timers.
test('Shop Mode waits for speech output, stops on silence and preserves queued IDs', async () => {
  const vm = require('node:vm');
  const document = {
    getElementById: () => ({ after() {} }), createElement: () => ({}), addEventListener() {},
  };
  const window = { addEventListener() {}, SpeechRecognition: class {}, speechSynthesis: { speaking: false } };
  let timer;
  const sandbox = vm.createContext({ window, document, crypto, navigator: { onLine: false }, TypeError,
    setTimeout(fn) { timer = fn; }, clearTimeout() { timer = null; } });
  const run = (code) => vm.runInContext(code, sandbox);
  run(fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8').replace(/\binit\(\);\s*$/, ''));
  run('setMic = showReply = render = updateNet = () => {}; tb = (key) => key; app.recognition = setupRecognition(); setupShop()');
  const app = run('app');
  let starts = 0;
  app.recognition.start = () => { starts++; app.recognition.onstart(); };
  app.recognition.abort = () => {};
  app.shopButton.onclick();
  assert.equal(starts, 1);
  await app.recognition.onend();
  window.speechSynthesis.speaking = true;
  timer();
  assert.equal(starts, 1);
  window.speechSynthesis.speaking = false;
  timer();
  assert.equal(starts, 2);
  app.shop.lastSpeech -= 61000;
  await app.recognition.onend();
  assert.equal(app.shop, null);
  app.shopButton.onclick();
  app.recognition.onresult({ results: [Object.assign([{ transcript: 'bas karo' }], { isFinal: true })] });
  await app.recognition.onend();
  assert.equal(app.shop, null);

  run('api = async (_, body) => { globalThis.sent = body; throw new TypeError() }');
  await run("send('Ramesh paid 100', true, null, ['Sunita paid 100'], 'browser')");
  assert.ok(sandbox.sent.pending.commandId);
  sandbox.navigator.onLine = true;
  await run("api = async (_, body) => { globalThis.resent = body; return {status:'done'} }; flushQueue()");
  assert.equal(sandbox.sent.pending.commandId, sandbox.resent.pending.commandId);
  assert.equal(sandbox.resent.alts[0], 'Sunita paid 100');
  assert.equal(app.queue.length, 0);
});

test('HTTP retries of a spoken confirmation and undo apply once', async (t) => {
  const { server } = require('../server');
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  async function post(text, commandId, question) {
    const result = await fetch('http://127.0.0.1:' + server.address().port + '/api/command', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-space': 'httpcheck123' },
      body: JSON.stringify({ text, pending: { commandId, question }, source: 'browser', lang: 'hi' }),
    });
    assert.equal(result.status, 200);
    return result.json();
  }
  await post('Sunita paid 120', 'first');
  const ask = await post('Ramesh 500', 'ask');
  assert.equal(ask.status, 'pending');
  const saved = await post('haan', 'confirm', ask.pending);
  assert.ok(saved.transactionId);
  assert.equal((await post('haan', 'confirm', ask.pending)).transactionId, saved.transactionId);
  assert.equal((await post('undo', 'undo-one')).state.summary.entries, 1);
  assert.equal((await post('undo', 'undo-one')).state.summary.collected, 120);
});

// Sentences a mentor might try off-script.
const answer = (res, text = 'haan') => say(text, res.pending);

test('goods handed over is udhaar, read back before saving', async () => {
  const ask = await say('Ramesh ko 500 ka saman diya');
  assert.equal(ask.pending.action.kind, 'credit');
  await answer(ask);
  assert.equal(store.balanceOf('c1'), 950);
});

test('quantities and model numbers are never money', async () => {
  assert.equal((await say('Ramesh ne 2 kilo chawal liya')).transactionId, undefined);
  for (const text of ['Ramesh ne aaj 2 kilo chawal 120 rupaye udhaar liya', 'Ramesh ne 120 udhaar liya phone 2']) {
    const ask = await say(text);
    assert.equal(ask.pending.action.amount, 120, text);
  }
  assert.equal(store.summary().entries, 0);
});

test('settling in full always asks and pays exactly what is due', async () => {
  for (const text of ['Ramesh ne poora paisa de diya', 'रमेश ने पूरा पैसा दे दिया', 'Ramesh ka hisaab clear karo', 'రమేష్ మొత్తం డబ్బు ఇచ్చాడు']) {
    store.reset();
    const ask = await say(text);
    assert.equal(ask.pending.why, 'settle', text);
    await answer(ask);
    assert.equal(store.balanceOf('c1'), 0, text);
  }
  store.reset();
  assert.equal((await say('Ramesh ne pura paisa nahi diya')).pending, undefined);
});

test('phone numbers and new customers are saved by voice, after a yes', async () => {
  await answer(await say('रमेश का नंबर 98765 43210 है'));
  assert.equal(store.getCustomer('c1').phone, '9876543210');
  await answer(await say('नया ग्राहक राजू जोड़ो'), 'skip');
  assert.ok(store.customers().some((c) => c.name === 'Raju'));
  assert.equal(store.summary().entries, 0);
});

test('two people in one sentence, collection questions and picking by number', async () => {
  assert.match((await say('Ramesh aur Sunita dono ne 100 liye')).reply, /one amount/);
  assert.equal((await say('Aaj kitna collection hua')).intent, 'summary');
  const ask = await say('Anil 100 udhaar');
  assert.equal((await answer(ask, '2')).status, 'done');
});

test('a question can be answered by a server instance that never saw it', async () => {
  const ask = await say('Anil 100 udhaar');
  store.load().context = {};
  assert.ok((await answer(ask, 'Sharma')).transactionId);
  const forged = { ...ask.pending, action: { ...ask.pending.action, amount: 9000 } };
  store.load().context = {};
  assert.equal((await say('Sharma', forged)).transactionId, undefined);
});

test('one person\'s hisaab is their balance, and new names come out clean', async () => {
  for (const text of ['Ramesh ka hisaab batao', 'Ramesh ka khata dikhao']) {
    const res = await say(text);
    assert.equal(res.intent, 'balance', text);
    assert.match(res.reply, /450/);
  }
  assert.equal((await say('aaj ka hisaab batao')).intent, 'summary');
  for (const text of ['Ravi naya grahak hai', 'add a new customer called Ravi']) {
    store.reset();
    assert.equal((await say(text)).pending.name, 'Ravi', text);
  }
});

test('English settle and add-customer phrasings survive normalisation', async () => {
  for (const text of ['Ramesh paid in full', 'Ramesh cleared the account']) {
    store.reset();
    assert.equal((await say(text)).pending?.why, 'settle', text);
  }
  assert.equal((await say('new customer Ravi')).pending.name, 'Ravi');
});
