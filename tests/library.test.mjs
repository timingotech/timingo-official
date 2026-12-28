import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const source = readFileSync(new URL('../api/library.js', import.meta.url), 'utf8')
  .replace("import { createClient } from '@supabase/supabase-js';", 'const createClient = () => ({ storage: { from: () => ({ download: async () => ({ error: { statusCode: 404 } }) }) }, ...globalThis.libraryTestClient });')
.replace('../serverlib/library-config.js', new URL('../serverlib/library-config.js', import.meta.url).href)
  .replace('../serverlib/library-admin.js', new URL('../serverlib/library-admin.js', import.meta.url).href);
const { default: handler } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
process.env.SUPABASE_URL = 'https://example.invalid';
process.env.SUPABASE_SERVICE_KEY = 'test-only';
process.env.RESEND_API_KEY = 'test-only';
async function run(method, body = {}, token, query = {}) {
  const response = { statusCode: 200, setHeader() {}, status(value) { this.statusCode = value; return this; }, json(value) { this.body = value; return this; } };
  await handler({ method, body, query, headers: token ? { authorization: `Bearer ${token}` } : {} }, response);
  return response;
}

test('rejects requests without a session before accessing user data', async () => {
  globalThis.libraryTestClient = {};
  assert.equal((await run('GET')).statusCode, 401);
  assert.equal((await run('PUT', { page: 2 })).statusCode, 401);
  assert.equal((await run('DELETE')).statusCode, 401);
});
test('requires explicit consent for registration', async () => {
  globalThis.libraryTestClient = {};
  assert.equal((await run('POST', { action: 'request-code', mode: 'signup', email: 'reader@example.com', name: 'Reader', consent: false })).statusCode, 400);
});
test('only confirms sending after the email provider accepts the code, never exposes it', async () => {
  const originalFetch = globalThis.fetch;
  let mail;
  globalThis.libraryTestClient = { auth: { admin: { generateLink: async () => ({ data: { properties: { email_otp: '12345678' } } }) } } };
  try {
    globalThis.fetch = async (url, options) => { mail = JSON.parse(options.body); return { ok: true, json: async () => ({ id: 'test-email-id' }) }; };
    const result = await run('POST', { action: 'request-code', mode: 'signup', email: 'code-success@example.com', name: 'Reader', consent: true });
    assert.equal(result.statusCode, 200);
    assert.equal(result.body.sent, true);
    assert.equal(result.body.codeLength, 8);
    assert.equal(JSON.stringify(result.body).includes('12345678'), false);
    assert.ok(mail.text.includes('12345678'));
    assert.equal((await run('POST', { action: 'request-code', mode: 'signup', email: 'code-success@example.com', name: 'Reader', consent: true })).statusCode, 429);
  } finally { globalThis.fetch = originalFetch; }
});
test('returns a real error when the email provider rejects delivery', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.libraryTestClient = { auth: { admin: { generateLink: async () => ({ data: { properties: { email_otp: '12345678' } } }) } } };
  try {
    globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({ name: 'invalid_api_key' }) });
    const result = await run('POST', { action: 'request-code', mode: 'login', email: 'code-failure@example.com' });
    assert.equal(result.statusCode, 503);
    assert.equal(result.body.sent, undefined);
  } finally { globalThis.fetch = originalFetch; }
});
test('incorrect codes do not create a session or save a profile', async () => {
  globalThis.libraryTestClient = { auth: { verifyOtp: async () => ({ data: {}, error: new Error('Invalid code') }) } };
  const result = await run('POST', { action: 'verify-code', mode: 'signup', email: 'wrong-code@example.com', name: 'Reader', consent: true, code: '00000000' });
  assert.equal(result.statusCode, 400);
  assert.equal(result.body.token, undefined);
});
test('valid codes create a session and save the verified profile', async () => {
  let profile;
  globalThis.libraryTestClient = { auth: { verifyOtp: async ({ token, type }) => {
    assert.equal(token, '12345678'); assert.equal(type, 'email');
    return { data: { session: { access_token: 'verified-session' }, user: { id: 'verified-reader' } } };
  }, admin: { updateUserById: async (id, value) => { profile = { id, ...value.user_metadata }; return {}; } } } };
  const result = await run('POST', { action: 'verify-code', mode: 'signup', email: 'valid-code@example.com', name: 'Reader', consent: true, updates: false, code: '12345678' });
  assert.equal(result.body.token, 'verified-session');
  assert.equal(profile.id, 'verified-reader');
  assert.equal(profile.full_name, 'Reader');
  assert.equal(profile.marketing_consent, false);
});
test('rejects an expired or invalid session', async () => {
  globalThis.libraryTestClient = { auth: { getUser: async () => ({ data: { user: null }, error: new Error('Expired') }) } };
  assert.equal((await run('GET', {}, 'expired')).statusCode, 401);
});
test('saves bookmarks against the verified user, ignoring a supplied user ID', async () => {
  let saved;
  globalThis.libraryTestClient = { auth: { getUser: async () => ({ data: { user: { id: 'verified-reader' } } }), admin: { updateUserById: async (id, value) => { saved = { user_id: id, page: value.user_metadata.library_page }; return {}; } } } };
  assert.equal((await run('PUT', { page: 12, user_id: 'another-reader' }, 'valid')).statusCode, 200);
  assert.equal(saved.user_id, 'verified-reader');
  assert.equal(saved.page, 12);
  assert.equal((await run('PUT', { page: 43 }, 'valid')).statusCode, 400);
});
test('reader account deletion is handled through support and the admin panel', async () => {
  let deleted;
  globalThis.libraryTestClient = { auth: { getUser: async () => ({ data: { user: { id: 'verified-reader' } } }), admin: { deleteUser: async id => { deleted = id; return {}; } } } };
  assert.equal((await run('DELETE', { user_id: 'another-reader' }, 'valid')).statusCode, 405);
  assert.equal(deleted, undefined);
});
test('public settings do not expose editor identity or private records', async () => {
  globalThis.libraryTestClient = { storage: { from: () => ({ download: async () => ({ data: new Blob([JSON.stringify({ updatedBy: 'private@example.com', updatedAt: 'today', announcement: 'Hello' })]) }) }) } };
  const result = await run('GET', {}, undefined, { view: 'settings' });
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.settings.announcement, 'Hello');
  assert.equal(result.body.settings.updatedBy, undefined);
});
test('reader tokens and forged user metadata do not grant admin access', async () => {
  globalThis.libraryTestClient = { auth: { getUser: async () => ({ data: { user: { id: 'reader', email: 'reader@example.com', email_confirmed_at: 'today', user_metadata: { library_admin: true } } } }) } };
  assert.equal((await run('GET', {}, 'reader-token', { view: 'admin' })).statusCode, 403);
});
test('suspension blocks an already-issued reader token', async () => {
  globalThis.libraryTestClient = { auth: { getUser: async () => ({ data: { user: { id: 'reader', app_metadata: { library_suspended: true } } } }) } };
  assert.equal((await run('GET', {}, 'reader-token')).statusCode, 403);
});
