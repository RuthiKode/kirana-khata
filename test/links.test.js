const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'khata-links-'));
delete process.env.ANTHROPIC_API_KEY;
delete process.env.PENDING_SECRET;
const { server } = require('../server');
const links = require('../src/links');

test('customer links hide the ledger id, stay scoped, and answers never move money', async (t) => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const shop = 'linkshop12345';
  const call = async (url, body, headers = {}) => fetch(base + url, body ? { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) } : { headers });
  const state = async () => (await call('/api/state', null, { 'x-space': shop })).json();
  const before = await state();
  const ramesh = before.customers.find((c) => c.id === 'c1');
  const other = before.customers.find((c) => c.id === 'c2');

  const page = await (await call(`/statement?t=${ramesh.statement}`)).text();
  assert.match(page, /Ramesh/);
  assert.ok(!page.includes(shop));
  assert.equal((await call(`/statement?c=c1&s=${shop}`)).status, 404);
  const bad = ramesh.statement.slice(0, -2) + (ramesh.statement.endsWith('AA') ? 'BB' : 'AA');
  assert.equal(links.open(bad), null);

  const entry = before.transactions.find((x) => x.customerId === 'c1');
  const respond = async (token, response) => (await (await call('/api/statement/respond', { t: token, entryId: entry.id, response })).json()).ok;
  assert.equal(await respond(other.statement, 'dispute'), false);
  assert.equal(await respond(ramesh.statement, 'delete'), false);
  assert.equal(await respond(ramesh.statement, 'dispute'), true);
  const after = await state();
  assert.equal(after.customers.find((c) => c.id === 'c1').balance, ramesh.balance);
  assert.equal(after.transactions.find((x) => x.id === entry.id).response, 'dispute');
});
