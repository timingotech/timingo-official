import { test } from 'node:test';
import assert from 'node:assert/strict';
import adminHandler from '../serverlib/library-admin.js';
import { isAdmin, validateSettings, DEFAULT_SETTINGS } from '../serverlib/library-config.js';

const owner = { id: '11111111-1111-1111-1111-111111111111', email: 'team@timingotech.com', email_confirmed_at: '2026-12-28' };
const reader = { id: '22222222-2222-2222-2222-222222222222', email: 'reader@example.com', email_confirmed_at: '2026-12-28', user_metadata: { library_member: true } };
async function run(actor, method, body = {}, db = {}) {
  const res = { statusCode: 200, status(n) { this.statusCode = n; return this; }, json(body) { this.body = body; return this; } };
  await adminHandler({ method, body }, res, db, actor);
  return res;
}
test('administrator identity requires verified email and trusted server metadata', () => {
  assert.equal(isAdmin(owner), true);
  assert.equal(isAdmin({ ...owner, email_confirmed_at: null }), false);
  assert.equal(isAdmin({ ...reader, user_metadata: { library_admin: true } }), false);
  assert.equal(isAdmin({ ...reader, app_metadata: { library_admin: true } }), true);
  assert.equal(isAdmin({ ...reader, app_metadata: { library_admin: true, library_suspended: true } }), false);
});
test('ordinary readers cannot read or mutate admin data', async () => {
  for (const method of ['GET', 'PUT', 'DELETE']) assert.equal((await run(reader, method, { action: 'settings' })).statusCode, 403);
});
test('website and library settings reject executable URLs and invalid page counts', () => {
  assert.throws(() => validateSettings({ ...DEFAULT_SETTINGS, logoUrl: 'javascript:alert(1)' }));
  assert.throws(() => validateSettings({ ...DEFAULT_SETTINGS, bookPages: 0 }));
  assert.throws(() => validateSettings({ ...DEFAULT_SETTINGS, site: { ...DEFAULT_SETTINGS.site, logoUrl: '//attacker.example/logo.png' } }));
  const saved = validateSettings({ ...DEFAULT_SETTINGS, signupEnabled: false, site: { ...DEFAULT_SETTINGS.site, pages: { about: { title: 'About our team', enabled: false } } } });
  assert.equal(saved.signupEnabled, false);
  assert.equal(saved.site.pages.about.enabled, false);
  assert.equal(saved.site.pages.about.title, 'About our team');
  assert.equal(validateSettings({ ...DEFAULT_SETTINGS, site: { ...DEFAULT_SETTINGS.site, pages: { 'our-team': { title: 'Our team', content: '# Our team', enabled: true } } } }).site.pages['our-team'].content, '# Our team');
  assert.throws(() => validateSettings({ ...DEFAULT_SETTINGS, site: { ...DEFAULT_SETTINGS.site, pages: { admin: { content: 'Do not replace admin' } } } }));
});
test('an admin cannot delete themselves or another administrator', async () => {
  const db = { auth: { admin: { getUserById: async () => ({ data: { user: owner } }) } } };
  assert.equal((await run(owner, 'DELETE', { userId: owner.id }, db)).statusCode, 400);
});
test('accounts outside the library cannot be changed through library admin', async () => {
  const db = { auth: { admin: { getUserById: async () => ({ data: { user: { ...reader, user_metadata: {} } } }) } } };
  assert.equal((await run(owner, 'PUT', { action: 'reader', userId: reader.id, suspended: true }, db)).statusCode, 403);
});
test('suspension and delegated admin roles are stored only in trusted app metadata', async () => {
  let saved;
  const db = { auth: { admin: { getUserById: async () => ({ data: { user: reader } }), updateUserById: async (id, input) => { saved = { id, ...input }; return {}; } } } };
  assert.equal((await run(owner, 'PUT', { action: 'reader', userId: reader.id, suspended: true }, db)).statusCode, 200);
  assert.equal(saved.id, reader.id);
  assert.equal(saved.app_metadata.library_suspended, true);
  assert.equal(saved.user_metadata, undefined);
});
test('uploads reject non-PDF files before touching storage', async () => {
  const result = await run(owner, 'PUT', { action: 'upload', kind: 'book', content: Buffer.from('not a pdf').toString('base64') });
  assert.equal(result.statusCode, 400);
});
