import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const source = readFileSync(new URL('../api/library.js', import.meta.url), 'utf8')
  .replace("import { createClient } from '@supabase/supabase-js';", 'const createClient = () => globalThis.libraryTestClient;');
const { default: handler } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
process.env.SUPABASE_URL = 'https://example.invalid';
process.env.SUPABASE_SERVICE_KEY = 'test-only';
async function run(method, body = {}, token) {
  const response = { statusCode: 200, setHeader() {}, status(value) { this.statusCode = value; return this; }, json(value) { this.body = value; return this; } };
  await handler({ method, body, headers: token ? { authorization: `Bearer ${token}` } : {} }, response);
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
  assert.equal((await run('POST', { action: 'signup', email: 'reader@example.com', password: 'long-test-password', name: 'Reader', consent: false })).statusCode, 400);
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
test('deletes only the verified account', async () => {
  let deleted;
  globalThis.libraryTestClient = { auth: { getUser: async () => ({ data: { user: { id: 'verified-reader' } } }), admin: { deleteUser: async id => { deleted = id; return {}; } } } };
  assert.equal((await run('DELETE', { user_id: 'another-reader' }, 'valid')).statusCode, 200);
  assert.equal(deleted, 'verified-reader');
});
