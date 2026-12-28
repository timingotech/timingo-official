import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const source = readFileSync(new URL('../api/track-event.js', import.meta.url), 'utf8');
const { default: handler } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const originalFetch = globalThis.fetch;
const event = { event_type: 'form_submit', url: 'https://timingotech.com/digital-income', event_name: 'library-signup', metadata: { action: '/api/library', method: 'POST' } };
async function run(body = event, headers = {}, method = 'POST') {
  const response = { statusCode: 200, setHeader() {}, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await handler({ method, headers: { host: 'timingotech.com', origin: 'https://timingotech.com', ...headers }, body }, response);
  return response;
}
test('forwards valid events to the fixed upstream without browser credentials', async () => {
  let request;
  globalThis.fetch = async (url, options) => { request = { url, options }; return { ok: true }; };
  try {
    assert.equal((await run({ ...event, password: 'do-not-forward', metadata: { ...event.metadata, password: 'do-not-forward' } })).statusCode, 200);
    assert.equal(request.url, 'https://leadgen-1087946781393.europe-west1.run.app/track/event');
    assert.equal(request.options.headers.Origin, undefined);
    assert.equal(request.options.headers.Authorization, undefined);
    assert.equal(JSON.stringify(JSON.parse(request.options.body)).includes('do-not-forward'), false);
    assert.equal(JSON.parse(request.options.body).metadata.method, 'POST');
  } finally { globalThis.fetch = originalFetch; }
});
test('rejects cross-site callers, unrelated page URLs and oversized events', async () => {
  assert.equal((await run(event, { origin: 'https://unrelated.example' })).statusCode, 403);
  assert.equal((await run({ ...event, url: 'https://unrelated.example/' })).statusCode, 400);
  assert.equal((await run({ ...event, event_name: 'x'.repeat(9000) })).statusCode, 413);
  assert.equal((await run('not json')).statusCode, 400);
  assert.equal((await run(event, {}, 'GET')).statusCode, 405);
});
test('does not report upstream failures as successful delivery', async () => {
  try {
    globalThis.fetch = async () => ({ ok: false, status: 500 });
    assert.equal((await run()).statusCode, 502);
    globalThis.fetch = async () => { throw new Error('timeout'); };
    assert.equal((await run()).statusCode, 502);
  } finally { globalThis.fetch = originalFetch; }
});
test('tracker sends same-origin beacons and falls back if the queue is full', async () => {
  const requests = [];
  const beacons = [];
  const listeners = {};
  const context = { window: { location: { href: event.url, origin: 'https://timingotech.com' } },
    document: { addEventListener(name, callback) { listeners[name] = callback; } },
    navigator: { sendBeacon(url, body) { beacons.push({ url, body }); return false; } },
    Blob, console, fetch: async (url, options) => { requests.push({ url, options }); return { ok: true }; } };
  vm.runInNewContext(readFileSync(new URL('../public/tracking.js', import.meta.url), 'utf8'), context);
  const tracker = context.window.LinkTracker;
  Object.assign(tracker.config, { apiUrl: 'https://timingotech.com', eventPath: '/api/track-event', trackScroll: false, trackSessionDuration: false });
  tracker.attachListeners();
  const attributes = { id: 'library-signup', action: '/api/library', method: 'post' };
  listeners.submit({ target: { tagName: 'FORM', getAttribute: key => attributes[key] || null } });
  await Promise.resolve();
  assert.equal(beacons[0].url, 'https://timingotech.com/api/track-event');
  assert.equal(requests[0].url, beacons[0].url);
  const data = JSON.parse(requests[0].options.body);
  assert.equal(data.event_name, 'library-signup');
  assert.equal(data.metadata.method, 'POST');
  assert.equal(data.user_email, null);
});
