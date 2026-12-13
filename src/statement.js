// A one-page statement for one customer, opened from a link in WhatsApp.
// It lists every udhaar and payment with a running balance, and a play button
// for each voice receipt, so "I never took that" can be settled by listening.

const { upiLink, qrSvg } = require('./pay');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rs = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
const dayOnly = (ts) => new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const when = (ts) => new Date(ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });

// Ways to pay what is due. A UPI app opens from the button on a phone; the QR
// is for a second screen.
function payCard(st) {
  const { vpa, phone } = st.pay || {};
  if (!(st.balance > 0) || !(vpa || phone)) return '';
  const link = vpa && upiLink({ vpa }, st.shop, st.balance);
  const row = (label, value) => `<p class="payee"><span class="muted">${label}</span> <b>${esc(value)}</b> <button data-copy="${esc(value)}">Copy</button></p>`;
  return `
  <div class="card pay">
    <div>भुगतान करें / Pay ${rs(st.balance)}</div>
    ${link ? `<a class="paybtn" href="${esc(link)}">Pay Now · अभी भुगतान करें</a>
    <div class="qr">${qrSvg(link)}</div><p class="muted">दूसरे फ़ोन से स्कैन करें · Scan from another phone</p>` : ''}
    ${vpa ? row('UPI ID', vpa) : ''}
    ${phone ? row('मोबाइल / Mobile', phone) : ''}
    <p class="muted">भुगतान के बाद दुकानदार एंट्री करेगा · The shop records your payment after receiving it.</p>
  </div>`;
}

// Optional: the customer can say an entry looks right or is wrong. Silence changes nothing.
function answer(e) {
  if (e.response) return e.response === 'dispute' ? '<span class="credit">✗ गलत बताया · Marked wrong</span>' : '<span class="payment">✓ सही · Looks right</span>';
  return `<span class="answer" data-id="${esc(e.id)}"><button data-r="agree">✓ सही · Right</button> <button data-r="dispute">✗ गलत · Wrong</button></span>`;
}

function renderStatement(st, token) {
  const q = `&t=${encodeURIComponent(token)}`;
  const rows = [...st.entries].reverse().map((e) => `
      <tr>
        <td>${esc(when(e.ts))}</td>
        <td class="${e.type}">${e.type === 'credit' ? 'उधार / Credit' : 'जमा / Paid'}${e.partial ? '<br><small class="muted">आंशिक · Part payment before due date</small>' : ''}</td>
        <td class="num ${e.type}">${e.type === 'credit' ? '+' : '−'}${rs(e.amount)}</td>
        <td class="num">${rs(e.balance)}</td>
        <td>${e.audio ? `<audio controls preload="none" src="/api/audio?id=${encodeURIComponent(e.id)}${q}"></audio>` : '<span class="muted">—</span>'}</td>
        <td>${answer(e)}</td>
      </tr>`).join('');
  const overdue = st.due && st.balance > 0 ? `<p${st.lateDays ? ' class="warn"' : ''}>भुगतान की तारीख · Due date: ${esc(dayOnly(st.due))}${st.lateDays ? ` · ${st.lateDays} दिन देर · ${st.lateDays} days late` : ''}</p>` : '';
  return `<!doctype html>
<html lang="hi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Mukta:wght@400;600;700;800&display=swap">
<title>${esc(st.customer.name)} · खाता विवरण / Statement</title>
<style>
  :root { --ink:#1f2933; --muted:#6b7280; --line:#e5e7eb; --brand:#c24a15; --bahi:#8e1b17; --red:#b3261e; --green:#1b6a39; }
  * { box-sizing: border-box; }
  body { margin:0; font:16px/1.5 Mukta,"Nirmala UI",system-ui,sans-serif; color:var(--ink); background:#fbf6ea; }
  main { max-width:760px; margin:0 auto; padding:20px 16px 48px; }
  h1 { font-size:22px; margin:0; color:var(--bahi); } .shop { color:var(--muted); margin:2px 0 16px; }
  main::before { content:""; display:block; width:56px; height:5px; margin-bottom:10px; border-radius:3px; background:var(--bahi); }
  .card { background:#fffdf6; border:1px solid #ddd3c0; border-radius:14px; padding:16px; margin-bottom:16px; }
  .big { display:inline-block; font-size:40px; font-weight:800; line-height:1.2; border-bottom:4px double var(--ink); color:${st.balance > 0 ? 'var(--red)' : 'var(--green)'}; }
  .warn { color:var(--red); font-weight:600; margin:6px 0 0; }
  table { width:100%; border-collapse:collapse; font-size:14px; }
  th, td { text-align:left; padding:8px 6px; border-bottom:1px solid var(--line); vertical-align:middle; }
  th { color:var(--muted); font-weight:600; font-size:12px; text-transform:uppercase; letter-spacing:.04em; }
  .num { text-align:right; white-space:nowrap; } .credit { color:var(--red); } .payment { color:var(--green); } .muted { color:var(--muted); }
  audio { height:32px; max-width:150px; }
  .pay { text-align:center; }
  .paybtn { display:block; margin:12px 0; padding:14px; border-radius:12px; background:var(--brand); color:#fff; font-weight:700; text-decoration:none; }
  .qr svg { width:200px; height:200px; }
  .payee { margin:8px 0; overflow-wrap:anywhere; }
  button { font:inherit; padding:8px 14px; border-radius:10px; border:1px solid var(--line); background:#fff; cursor:pointer; }
  .scroll { overflow-x:auto; }
  footer { color:var(--muted); font-size:13px; margin-top:12px; }
  /* On a phone each entry is a slip, so nothing scrolls sideways. */
  @media (max-width: 560px) {
    thead { display:none; }
    table, tbody { display:block; }
    tr { display:grid; grid-template-columns:1fr auto; gap:4px 12px; padding:12px 0; border-bottom:1px solid var(--line); }
    td { display:block; padding:0; border:0; }
    td.num { grid-column:1 / -1; text-align:left; font-size:22px; font-weight:700; }
    td:nth-child(4) { grid-column:1 / -1; text-align:left; color:var(--muted); font-size:14px; font-weight:400; }
    td:nth-child(4)::before { content:'बाकी / Balance  '; }
    td:nth-child(5), td:nth-child(6) { grid-column:1 / -1; }
    td:nth-child(5):has(> .muted) { display:none; }
    td[colspan] { grid-column:1 / -1; }
  }
  @media print { body { background:#fff; } .actions, .pay, audio { display:none; } .card { border:none; padding:0; } }
</style>
</head>
<body>
<main>
  <h1>${esc(st.customer.name)} · खाता विवरण</h1>
  <p class="shop">${esc(st.shop)} · ${esc(new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }))}</p>
  <div class="card">
    <div>${st.balance > 0 ? 'कुल बाकी / Balance due' : 'कोई बकाया नहीं / All clear'}</div>
    <div class="big">${rs(Math.max(0, st.balance))}</div>
    ${overdue}
    <div class="actions"><button onclick="window.print()">🖨 Print / Save as PDF</button></div>
  </div>${payCard(st)}
  <div class="card scroll">
    <table>
      <thead><tr><th>Date</th><th>Type</th><th class="num">Amount</th><th class="num">Balance</th><th>Voice receipt</th><th>Your answer (optional)</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="6" class="muted">No entries yet.</td></tr>'}</tbody>
    </table>
  </div>
  <footer>Each ▶ is the shopkeeper's own voice, recorded when the entry was made. Your answer is a note to the shop; it does not change the balance. 📒 Kirana Khata</footer>
</main>
<script>
document.addEventListener('click', async (e) => {
  const c = e.target.closest('[data-copy]');
  if (c) return navigator.clipboard.writeText(c.dataset.copy).then(() => { c.textContent = 'Copied ✓'; });
  const b = e.target.closest('.answer button');
  if (!b) return;
  const box = b.parentElement;
  const res = await fetch('/api/statement/respond', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ t: ${JSON.stringify(token).replace(/</g, '')}, entryId: box.dataset.id, response: b.dataset.r }) }).then((r) => r.json()).catch(() => null);
  if (res && res.ok) location.reload(); else alert('Could not send. Please try again.');
});
</script>
</body>
</html>`;
}

// The Pay Now page in a bill. Everything it needs travels in the link, so it
// still opens after a hosted server has forgotten the ledger.
function renderPay({ vpa, shop, amount }) {
  const card = payCard({ balance: amount, pay: { vpa }, shop });
  return `<!doctype html>
<html lang="hi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Pay Now · ${esc(shop)}</title>
<style>
  body { margin:0; font:16px/1.5 Mukta,"Nirmala UI",system-ui,sans-serif; background:#fbf6ea; color:#1f2933; }
  main { max-width:420px; margin:0 auto; padding:24px 16px; text-align:center; }
  h1 { color:#8e1b17; font-size:22px; margin:0 0 16px; }
  .card { background:#fffdf6; border:1px solid #ddd3c0; border-radius:14px; padding:16px; }
  .paybtn { display:block; margin:12px 0; padding:16px; border-radius:12px; background:#c24a15; color:#fff; font-weight:700; font-size:18px; text-decoration:none; }
  .qr svg { width:220px; height:220px; } .muted { color:#645a4a; } .payee { overflow-wrap:anywhere; }
  button { font:inherit; padding:6px 12px; border-radius:10px; border:1px solid #ddd3c0; background:#fff; }
</style></head><body><main><h1>${esc(shop)}</h1>${card}</main>
<script>document.addEventListener('click', (e) => { const c = e.target.closest('[data-copy]'); if (c) navigator.clipboard.writeText(c.dataset.copy).then(() => { c.textContent = 'Copied ✓'; }); });</script>
</body></html>`;
}

module.exports = { renderStatement, renderPay };
