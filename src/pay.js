// UPI payment details for the customer's statement page. Nothing here moves or
// records money: the customer pays in their own UPI app, and the shopkeeper
// still enters the payment.

const QRCode = require('./vendor/qrcode'); // MIT, Kazuhiko Arase (see its LICENSE)
const M = require('./vendor/qrcode/QRErrorCorrectLevel').M;

const VPA_RE = /^[\w.-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,64}$/;
const PHONE_RE = /^[6-9]\d{9}$/;

// Empty fields are allowed (that way of paying is simply not offered).
function cleanPay(data) {
  const vpa = String(data?.vpa || '').trim();
  const phone = String(data?.phone || '').replace(/[\s-]/g, '').replace(/^(?:\+?91)(?=\d{10}$)/, '');
  if ((vpa && !VPA_RE.test(vpa)) || (phone && !PHONE_RE.test(phone))) return null;
  return { vpa, phone };
}

function upiLink({ vpa }, shop, amount) {
  const q = { pa: vpa, pn: shop, am: Number(amount).toFixed(2), cu: 'INR', tn: 'Kirana Khata udhaar' };
  return `upi://pay?${Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%40/g, '@')}`).join('&')}`;
}

function qrSvg(text) {
  const qr = new QRCode(-1, M);
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="UPI QR code" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

module.exports = { cleanPay, upiLink, qrSvg };
