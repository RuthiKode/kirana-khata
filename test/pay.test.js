const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'khata-pay-'));
const store = require('../src/store');
const { cleanPay, upiLink, qrSvg } = require('../src/pay');
const { renderStatement } = require('../src/statement');

test('UPI details are validated', () => {
  assert.deepStrictEqual(cleanPay({ vpa: 'shop@okaxis', phone: '+91 98765-43210' }), { vpa: 'shop@okaxis', phone: '9876543210' });
  assert.strictEqual(cleanPay({ vpa: 'shop"><script>' }), null);
  assert.strictEqual(cleanPay({ phone: '12345' }), null);
});

test('pay link carries the due amount and encodes the shop name', () => {
  assert.strictEqual(upiLink({ vpa: 'shop@okaxis' }, 'A & B Store', 145),
    'upi://pay?pa=shop@okaxis&pn=A%20%26%20B%20Store&am=145.00&cu=INR&tn=Kirana%20Khata%20udhaar');
  assert.match(qrSvg('upi://pay?pa=shop@okaxis'), /^<svg[^]+<path d="M/);
});

test('statement offers payment only when money is due and details are set', () => {
  const st = { shop: 'S', customer: { name: 'Ramesh' }, balance: 100, overdueDays: 0, entries: [], pay: { vpa: 'shop@okaxis', phone: '' } };
  assert.match(renderStatement(st, 't'), /upi:\/\/pay\?pa=shop@okaxis/);
  assert.doesNotMatch(renderStatement({ ...st, balance: 0 }, 't'), /upi:\/\//);
  assert.doesNotMatch(renderStatement({ ...st, pay: undefined }, 't'), /upi:\/\//);
});

test('UPI details survive a backup and restore', () => {
  assert.strictEqual(store.setPay({ vpa: 'shop@okaxis' }), true);
  const copy = JSON.parse(JSON.stringify(store.backup()));
  store.reset();
  assert.strictEqual(store.restore(copy), true);
  assert.strictEqual(store.snapshot().pay.vpa, 'shop@okaxis');
});
