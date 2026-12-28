import { isAdmin, hasAdminRole, ownerEmails, loadSettings, saveSettings } from './library-config.js';
import { SUBMISSION_BUCKET } from './site-submissions.js';

export default async function adminHandler(req, res, db, actor) {
  if (!isAdmin(actor)) return res.status(403).json({ error: 'Administrator access is required.' });
  const body = req.body || {};
  if (req.method === 'GET' && req.query?.section === 'inbox') {
    const files = [];
    for (const kind of ['contact', 'demo', 'subscribe']) {
      const result = await db.storage.from(SUBMISSION_BUCKET).list(kind, { limit: 100, sortBy: { column: 'created_at', order: 'desc' } });
      if (result.error && !/not found/i.test(result.error.message || '')) throw result.error;
      files.push(...(result.data || []).filter(file => /^[0-9a-f-]{36}\.json$/i.test(file.name)).map(file => ({ kind, name: file.name, created: file.created_at })));
    }
    files.sort((a, b) => String(b.created).localeCompare(String(a.created)));
    const recent = files.slice(0, 50);
    const submissions = [];
    for (let offset = 0; offset < recent.length; offset += 8) {
      const chunk = await Promise.all(recent.slice(offset, offset + 8).map(async file => {
        const result = await db.storage.from(SUBMISSION_BUCKET).download(`${file.kind}/${file.name}`);
        if (result.error) throw result.error;
        return JSON.parse(await result.data.text());
      }));
      submissions.push(...chunk);
    }
    return res.status(200).json({ submissions });
  }
  if (body.action === 'submission' && ['PUT', 'DELETE'].includes(req.method)) {
    if (!['contact', 'demo', 'subscribe'].includes(body.kind) || !/^[0-9a-f-]{36}$/i.test(body.id || '')) return res.status(400).json({ error: 'Invalid submission.' });
    const path = `${body.kind}/${body.id}.json`;
    if (req.method === 'DELETE') {
      const result = await db.storage.from(SUBMISSION_BUCKET).remove([path]);
      if (result.error) throw result.error;
    } else {
      if (!['new', 'in-progress', 'resolved', 'archived'].includes(body.status)) return res.status(400).json({ error: 'Invalid status.' });
      const result = await db.storage.from(SUBMISSION_BUCKET).download(path);
      if (result.error) return res.status(404).json({ error: 'Submission not found.' });
      const record = JSON.parse(await result.data.text());
      const saved = await db.storage.from(SUBMISSION_BUCKET).upload(path, JSON.stringify({ ...record, status: body.status, updatedAt: new Date().toISOString() }), { contentType: 'application/json', upsert: true });
      if (saved.error) throw saved.error;
    }
    return res.status(200).json({ ok: true });
  }
  if (req.method === 'GET') {
    const users = [];
    let truncated = false;
    for (let page = 1; page <= 10; page++) {
      const result = await db.auth.admin.listUsers({ page, perPage: 500 });
      if (result.error) throw result.error;
      users.push(...result.data.users.filter(u => u.user_metadata?.library_member || u.app_metadata?.library_requested || isAdmin(u)));
      if (result.data.users.length < 500) break;
      if (page === 10) truncated = true;
    }
    return res.status(200).json({ email: actor.email, settings: await loadSettings(db), truncated,
      users: users.map(u => ({ id: u.id, email: u.email, name: u.user_metadata?.full_name || '',
        createdAt: u.created_at, lastSignIn: u.last_sign_in_at, confirmed: !!u.email_confirmed_at,
        page: u.user_metadata?.library_page || 1, updates: u.user_metadata?.marketing_consent === true,
        consentAt: u.user_metadata?.data_consent_at || null,
        suspended: u.app_metadata?.library_suspended === true, admin: hasAdminRole(u),
        owner: ownerEmails().includes(u.email?.toLowerCase()) })) });
  }
  if (req.method === 'PUT' && body.action === 'settings') {
    try { return res.status(200).json({ settings: await saveSettings(db, body.settings, actor) }); }
    catch (error) { return res.status(400).json({ error: error.message }); }
  }
  if (req.method === 'PUT' && body.action === 'upload') {
    if (!['book', 'workbook'].includes(body.kind) || typeof body.content !== 'string' || body.content.length > 2800000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(body.content)) return res.status(400).json({ error: 'Choose a PDF under 2 MB.' });
    const bytes = Buffer.from(body.content, 'base64');
    if (bytes.length > 2 * 1024 * 1024 || bytes.subarray(0, 5).toString() !== '%PDF-') return res.status(400).json({ error: 'Choose a valid PDF under 2 MB.' });
    const bucket = 'timingotech-library-files';
    const created = await db.storage.createBucket(bucket, { public: true, fileSizeLimit: 2 * 1024 * 1024, allowedMimeTypes: ['application/pdf'] });
    if (created.error && !/exist|duplicate/i.test(created.error.message)) throw new Error('Could not prepare PDF storage');
    const filename = `${body.kind}-${Date.now()}.pdf`;
    const uploaded = await db.storage.from(bucket).upload(filename, bytes, { contentType: 'application/pdf', upsert: false });
    if (uploaded.error) throw new Error('Could not upload this PDF');
    const { data } = db.storage.from(bucket).getPublicUrl(filename);
    return res.status(200).json({ url: data.publicUrl });
  }
  if ((req.method === 'PUT' && body.action === 'reader') || req.method === 'DELETE') {
    if (typeof body.userId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.userId)) return res.status(400).json({ error: 'Invalid reader.' });
    const found = await db.auth.admin.getUserById(body.userId);
    if (found.error || !found.data.user) return res.status(404).json({ error: 'Reader not found.' });
    const target = found.data.user;
    if (!(target.user_metadata?.library_member || target.app_metadata?.library_requested || isAdmin(target))) return res.status(403).json({ error: 'This account is outside the library.' });
    if (req.method === 'DELETE') {
      if (hasAdminRole(target) || actor.id === target.id) return res.status(400).json({ error: 'Admin accounts cannot be deleted here.' });
      const deleted = await db.auth.admin.deleteUser(target.id);
      if (deleted.error) throw deleted.error;
      return res.status(200).json({ ok: true });
    }
    const changes = {};
    if (typeof body.name === 'string') {
      if (!body.name.trim() || body.name.length > 100) return res.status(400).json({ error: 'Enter a name under 100 characters.' });
      changes.user_metadata = { full_name: body.name.trim() };
    }
    if (body.page !== undefined) {
      const settings = await loadSettings(db);
      if (!Number.isInteger(body.page) || body.page < 1 || body.page > settings.bookPages) return res.status(400).json({ error: 'Invalid bookmark page.' });
      changes.user_metadata = { ...changes.user_metadata, library_page: body.page };
    }
    if (typeof body.suspended === 'boolean' || typeof body.admin === 'boolean') {
      if ((ownerEmails().includes(target.email?.toLowerCase()) || actor.id === target.id) && (body.suspended === true || body.admin === false)) return res.status(400).json({ error: 'Owner and current administrator access is protected.' });
      changes.app_metadata = { ...target.app_metadata,
        ...(typeof body.suspended === 'boolean' ? { library_suspended: body.suspended } : {}),
        ...(typeof body.admin === 'boolean' ? { library_admin: body.admin } : {}) };
    }
    const saved = await db.auth.admin.updateUserById(target.id, changes);
    if (saved.error) throw saved.error;
    return res.status(200).json({ ok: true });
  }
  return res.status(405).json({ error: 'Method not allowed' });
}
