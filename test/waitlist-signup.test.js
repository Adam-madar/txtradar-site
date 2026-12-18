// Run: node --test test/*.test.js
// The signup function's rules, driven through real Request/Response objects.
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../supabase/functions/waitlist-signup/handler.ts');
const ENV = { turnstileSecret: 'ts-secret', supabaseUrl: 'https://db.test', serviceKey: 'svc-key' };
const GOOD = { full_name: 'Jane Doe', email: 'Jane@Example.com', note: 'Leases', website_hp: '', token: 'tok' };

function fakeNet({ verify = { success: true, hostname: 'txtradar.com', action: 'waitlist' }, insertStatus = 201, down = false } = {}) {
  const inserts = [];
  let verifies = 0;
  const fetch = async (url, init) => {
    if (String(url).includes('challenges.cloudflare.com')) {
      verifies++;
      if (down) throw new Error('network down');
      return Response.json(verify);
    }
    assert.equal(String(url), 'https://db.test/rest/v1/waitlist');
    inserts.push(JSON.parse(init.body));
    return new Response(null, { status: insertStatus });
  };
  return { fetch, inserts, verifies: () => verifies };
}
const post = (body, origin = 'https://txtradar.com') => new Request('https://fn.test/', {
  method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
async function run(body, opts = {}, env = ENV, origin) {
  const { handle } = await load();
  const net = fakeNet(opts);
  const res = await handle(post(body, origin), env, net.fetch);
  return { res, json: await res.json(), net };
}

test('a normal signup creates exactly one row', async () => {
  const { res, json, net } = await run(GOOD);
  assert.equal(res.status, 200);
  assert.deepEqual(json, { ok: true });
  assert.deepEqual(net.inserts, [{ full_name: 'Jane Doe', email: 'jane@example.com', note: 'Leases' }]);
});

test('no token: rejected, nothing inserted', async () => {
  const { res, net } = await run({ ...GOOD, token: '' });
  assert.equal(res.status, 403);
  assert.equal(net.inserts.length, 0);
});

for (const [name, verify] of [
  ['failed token', { success: false, 'error-codes': ['invalid-input-response'] }],
  ['token from another site', { success: true, hostname: 'evil.example', action: 'waitlist' }],
  ['token for another action', { success: true, hostname: 'txtradar.com', action: 'login' }],
]) {
  test(`${name}: rejected, nothing inserted`, async () => {
    const { res, net } = await run(GOOD, { verify });
    assert.equal(res.status, 403);
    assert.equal(net.inserts.length, 0);
  });
}

test('filled trap field: rejected before Cloudflare is asked', async () => {
  const { res, net } = await run({ ...GOOD, website_hp: 'http://spam' });
  assert.equal(res.status, 400);
  assert.equal(net.verifies(), 0);
  assert.equal(net.inserts.length, 0);
});

test('fails closed when the secret is missing or Cloudflare is down', async () => {
  const a = await run(GOOD, {}, { ...ENV, turnstileSecret: '' });
  const b = await run(GOOD, { down: true });
  assert.deepEqual([a.res.status, b.res.status], [503, 503]);
  assert.equal(a.net.inserts.length + b.net.inserts.length, 0);
});

test('caller cannot set invited_at and hide from the digest', async () => {
  const { net } = await run({ ...GOOD, invited_at: '2026-01-01', id: 'x' });
  assert.deepEqual(Object.keys(net.inserts[0]).sort(), ['email', 'full_name', 'note']);
});

test('bad input is a 400, never an insert', async () => {
  for (const body of ['{not json', 'null', '[]', { ...GOOD, email: 'nope' }, { ...GOOD, full_name: ' ' },
    { ...GOOD, full_name: 'x'.repeat(121) }, { ...GOOD, email: 'a@' + 'b'.repeat(160) + '.com' },
    { ...GOOD, note: 'x'.repeat(301) }, { ...GOOD, email: { a: 1 } }]) {
    const { res, net } = await run(body);
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 60));
    assert.equal(net.inserts.length, 0);
  }
});

test('duplicate email stays a 409; a database error is a 502', async () => {
  assert.equal((await run(GOOD, { insertStatus: 409 })).res.status, 409);
  assert.equal((await run(GOOD, { insertStatus: 500 })).res.status, 502);
});

test('CORS allows the site only, and preflight works', async () => {
  const { handle } = await load();
  const pre = (o) => handle(new Request('https://fn.test/', { method: 'OPTIONS', headers: { Origin: o } }), ENV, fakeNet().fetch);
  assert.equal((await pre('https://txtradar.com')).headers.get('access-control-allow-origin'), 'https://txtradar.com');
  assert.equal((await pre('https://evil.example')).headers.get('access-control-allow-origin'), null);
  assert.equal((await run(GOOD, {}, ENV, 'https://evil.example')).res.status, 403);
});
