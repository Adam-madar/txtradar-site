// Runs the real form script out of index.html against a tiny fake page.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
function formScript() {
  const at = html.indexOf('// ---- invite-only beta: early-access request form');
  assert.ok(at > 0, 'form script not found in index.html');
  return html.slice(at, html.indexOf('</script>', at));
}

function page({ status = 200, captcha = 'ok', hostname = 'localhost' } = {}) {
  const calls = [];
  const els = {};
  const el = (id) => (els[id] ??= {
    id, value: '', textContent: '', style: {}, disabled: false, children: [],
    appendChild(c) { this.children.push(c); return c; },
    remove() {}, addEventListener(type, fn) { this['on' + type] = fn; },
    querySelectorAll: () => [], querySelector: () => el('button'),
  });
  for (const m of html.matchAll(/\bid="(inv\w+)"/g)) el(m[1]);
  const turnstile = {
    render(_box, o) {
      calls.push({ turnstile: o });
      queueMicrotask(() => (captcha === 'ok' ? o.callback('tok-1') : o['error-callback']('x')));
      return 'w1';
    },
    remove() {},
  };
  const window = { turnstile };
  const ctx = {
    window, turnstile, location: { hostname }, setTimeout, clearTimeout, Promise, console,
    document: { getElementById: (id) => els[id] || null, createElement: () => el('new' + Math.random()), head: el('head') },
    fetch: async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return { ok: status === 200, status }; },
  };
  el('inviteForm');
  vm.runInNewContext(formScript(), ctx);
  els.invName.value = 'Jane Doe'; els.invEmail.value = 'Jane@Example.com'; els.invNote.value = 'Leases';
  return { els, calls, submit: () => els.inviteForm.onsubmit({ preventDefault() {} }) };
}
const sent = (p) => p.calls.filter((c) => c.url);

test('submits through the function with a token, never to the table', async () => {
  const p = page();
  await p.submit();
  assert.equal(sent(p).length, 1);
  assert.match(sent(p)[0].url, /\/functions\/v1\/waitlist-signup$/);
  assert.deepEqual(sent(p)[0].body, { full_name: 'Jane Doe', email: 'jane@example.com', note: 'Leases', website_hp: '', token: 'tok-1' });
  assert.match(p.els.invMsg.textContent, /on the list, Jane/);
  assert.ok(!html.includes('/rest/v1/waitlist'), 'page still writes to the table');
});

test('a failed check sends nothing, tells the visitor, and allows a retry', async () => {
  const p = page({ captcha: 'fail' });
  await p.submit();
  assert.equal(sent(p).length, 0);
  assert.match(p.els.invMsg.textContent, /didn't go through/);
  await p.submit();
  assert.equal(p.calls.filter((c) => c.turnstile).length, 2);
});

test('double click sends one request', async () => {
  const p = page();
  await Promise.all([p.submit(), p.submit()]);
  assert.equal(sent(p).length, 1);
});

test('duplicate and rejected signups get the right message', async () => {
  const dup = page({ status: 409 }); await dup.submit();
  assert.match(dup.els.invMsg.textContent, /already on the list/);
  const bad = page({ status: 403 }); await bad.submit();
  assert.match(bad.els.invMsg.textContent, /didn't go through/);
});

test('the live site uses a real Turnstile key, never the test key', async () => {
  const p = page({ hostname: 'txtradar.com' });
  await p.submit();
  const widget = p.calls.find((c) => c.turnstile);
  assert.ok(widget, 'no Turnstile widget was created');
  assert.match(widget.turnstile.sitekey, /^0x4/);
  assert.equal(sent(p).length, 1);
});
