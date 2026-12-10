#!/usr/bin/env node
// Accuracy harness: runs labelled sentences through the real engine and reports
// how often it gets the intent, the amount and the customer right, per language.
//
//   npm run bench                       all files in bench/data/
//   npm run bench -- --file my.jsonl    one file (repeat --file for more)
//   npm run bench -- --ai               also score with the AI fallback (needs ANTHROPIC_API_KEY)
//   npm run bench -- --out report.md    where to write the Markdown report (default bench/report.md)
//
// Each line of a .jsonl file:
//   {"id":"hi-01","lang":"hi","text":"रमेश ने 200 उधार लिए",
//    "expected":{"intent":"credit","amount":200,"customer":"c1"},
//    "alts":["…"], "source":"web-speech", "noise":"quiet", "note":"…"}
// expected.customer is a seed customer id (c1…c6), "choose" (the app should ask
// which one), "new" (the app should offer to add a customer) or omitted.
// Recordings made on /bench.html come out in exactly this format.

const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'khata-bench-'));
const API_KEY = process.env.ANTHROPIC_API_KEY;
delete process.env.ANTHROPIC_API_KEY; // rules-only unless --ai turns it back on

const engine = require('../src/engine');
const store = require('../src/store');
const llm = require('../src/llm');

const LANG_NAMES = Object.fromEntries(require('../src/langs').list().map((l) => [l.code, l.english]));

function args() {
  const a = process.argv.slice(2);
  const opts = { files: [], ai: false, out: path.join(__dirname, 'report.md') };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--file') opts.files.push(a[++i]);
    else if (a[i] === '--ai') opts.ai = true;
    else if (a[i] === '--out') opts.out = a[++i];
  }
  if (!opts.files.length) {
    const dir = path.join(__dirname, 'data');
    opts.files = fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(dir, f));
  }
  return opts;
}

function load(files) {
  const cases = [];
  for (const file of files) {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim());
    lines.forEach((line, i) => {
      let c;
      try { c = JSON.parse(line); } catch { throw new Error(`${file}:${i + 1} is not valid JSON`); }
      if (!c.text || !c.lang || !c.expected?.intent) throw new Error(`${file}:${i + 1} needs text, lang and expected.intent`);
      cases.push({ ...c, id: c.id || `${path.basename(file)}:${i + 1}`, source: c.source || path.basename(file, '.jsonl') });
    });
  }
  return cases;
}

// What the engine did with one sentence, in the same shape as `expected`.
function outcome(result) {
  let customer = result.customerId || null;
  if (!customer && result.pending?.type === 'choose') customer = 'choose';
  if (!customer && result.pending?.type === 'new') customer = 'new';
  if (!customer && result.pending?.action?.customerId) customer = result.pending.action.customerId;
  const wrote = Boolean(result.transactionId) || (result.intent === 'limit' && result.status === 'done' && result.limit !== undefined);
  return { intent: result.intent, amount: result.amount ?? null, customer, wrote, asked: result.status === 'pending', reply: result.reply };
}

function grade(expected, got) {
  const intent = got.intent === expected.intent;
  const amount = expected.amount === undefined ? null : got.amount === expected.amount;
  const customer = expected.customer === undefined ? null : got.customer === expected.customer;
  const all = intent && amount !== false && customer !== false;
  return { intent, amount, customer, all, wrongWrite: got.wrote && !all };
}

async function runOne(c, i) {
  // Each sentence starts from a fresh copy of the demo ledger.
  return store.inSpace(`bench${String(i).padStart(6, '0')}`, async () => {
    store.reset();
    const got = outcome(await engine.handle(c.text, c.lang, null, { alts: c.alts || [] }));
    const g = grade(c.expected, got);
    let altOk = null;
    if (Array.isArray(c.alts) && c.alts.length > 1) {
      altOk = false;
      for (const alt of c.alts) {
        store.reset();
        if (grade(c.expected, outcome(await engine.handle(alt, c.lang, null))).all) { altOk = true; break; }
      }
    }
    return { case: c, got, ...g, altOk, asked: got.asked };
  });
}

const pct = (n, d) => (d ? `${Math.round((100 * n) / d)}%` : '–');

function summarise(rows) {
  const s = { n: rows.length, intent: 0, amountN: 0, amount: 0, customerN: 0, customer: 0, all: 0, wrongWrites: 0, asked: 0, altN: 0, alt: 0 };
  for (const r of rows) {
    s.intent += r.intent;
    if (r.amount !== null) { s.amountN++; s.amount += r.amount; }
    if (r.customer !== null) { s.customerN++; s.customer += r.customer; }
    s.all += r.all;
    s.wrongWrites += r.wrongWrite;
    s.asked += r.asked;
    if (r.altOk !== null) { s.altN++; s.alt += r.altOk || r.all; }
  }
  return s;
}

function tableRow(label, s) {
  return `| ${label} | ${s.n} | ${pct(s.intent, s.n)} | ${pct(s.amount, s.amountN)} | ${pct(s.customer, s.customerN)} | **${pct(s.all, s.n)}** | ${s.wrongWrites} | ${pct(s.asked, s.n)} |${s.altN ? ` ${pct(s.alt, s.altN)} |` : ' – |'}`;
}

function report(title, rows) {
  const byLang = {};
  for (const r of rows) (byLang[r.case.lang] ||= []).push(r);
  const bySource = {};
  for (const r of rows) (bySource[r.case.source] ||= []).push(r);

  const out = [`## ${title}`, '', '| Language | Sentences | Intent | Amount | Customer | All correct | Wrong entries saved | Asked first | Correct in any guess |', '|---|---|---|---|---|---|---|---|---|'];
  for (const lang of Object.keys(LANG_NAMES)) if (byLang[lang]) out.push(tableRow(LANG_NAMES[lang], summarise(byLang[lang])));
  out.push(tableRow('**All**', summarise(rows)), '');
  if (Object.keys(bySource).length > 1) {
    out.push('| Source | Sentences | Intent | Amount | Customer | All correct | Wrong entries saved | Asked first | Correct in any guess |', '|---|---|---|---|---|---|---|---|---|');
    for (const [src, rs] of Object.entries(bySource)) out.push(tableRow(src, summarise(rs)));
    out.push('');
  }
  const misses = rows.filter((r) => !r.all);
  if (misses.length) {
    out.push(`### Misses (${misses.length})`, '', '| Id | Said | Expected | Got | Saved a wrong entry? | Note |', '|---|---|---|---|---|---|');
    const fmt = (o) => [o.intent, o.amount ?? '', o.customer ?? ''].filter((x) => x !== '').join(' · ');
    for (const r of misses) {
      out.push(`| ${r.case.id} | ${r.case.text.replace(/\|/g, '/')} | ${fmt(r.case.expected)} | ${fmt(r.got)} | ${r.wrongWrite ? '**yes**' : 'no (asked or refused)'} | ${(r.case.note || '').replace(/\|/g, '/')} |`);
    }
    out.push('');
  }
  return out.join('\n');
}

async function main() {
  const opts = args();
  const cases = load(opts.files);
  const sections = [];

  const rules = [];
  for (const [i, c] of cases.entries()) rules.push(await runOne(c, i));
  sections.push(report('Rules only (no API key)', rules));

  if (opts.ai) {
    if (!API_KEY) {
      sections.push('## Rules + AI fallback\n\nSkipped: set ANTHROPIC_API_KEY to score the AI fallback.\n');
    } else {
      process.env.ANTHROPIC_API_KEY = API_KEY;
      const ai = [];
      for (const [i, c] of cases.entries()) ai.push(await runOne(c, i + cases.length));
      sections.push(report(`Rules + AI fallback (${llm.MODEL})`, ai));
    }
  }

  const header = [
    '# Kirana Khata accuracy report',
    '',
    `Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC from ${opts.files.map((f) => path.relative(process.cwd(), f)).join(', ')}.`,
    '',
    '- **All correct**: intent, amount and customer all right. A sentence about two customers named Anil counts as right only if the app asks which one.',
    '- **Asked first**: the app read the entry back, asked which customer, or asked for a yes before saving. Safe, but each one costs the shopkeeper a second.',
    '- **Wrong entries saved**: the app wrote a wrong udhaar, payment or limit without asking. This is the number that matters most for trust; a miss that only asks again or says "say that again" is safe.',
    '- Rows marked "synthetic" are typed transcripts, not recordings. Record real speakers on /bench.html for real numbers.',
    '',
  ].join('\n');
  const md = `${header}\n${sections.join('\n')}`;
  fs.writeFileSync(opts.out, md);

  const s = summarise(rules);
  console.log(`Sentences: ${s.n}  ·  all correct: ${pct(s.all, s.n)}  ·  intent ${pct(s.intent, s.n)}  ·  amount ${pct(s.amount, s.amountN)}  ·  customer ${pct(s.customer, s.customerN)}  ·  wrong entries saved: ${s.wrongWrites}`);
  console.log(`Report: ${path.relative(process.cwd(), opts.out)}`);
}

main().catch((err) => { console.error(err.message); process.exit(1); });
