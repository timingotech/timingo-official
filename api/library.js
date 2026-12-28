import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(req.method)) return res.status(405).json({ error: 'Method not allowed' });
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) return res.status(503).json({ error: 'The library is being prepared. Please try again later.' });
  const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  try {
    const body = req.body || {};
    if (req.method === 'POST') {
      const { action, email, password, name, consent, updates } = body;
      if (!['signup', 'login'].includes(action) || typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password !== 'string' || password.length < 8 || password.length > 128) return res.status(400).json({ error: 'Enter a valid email and a password of 8–128 characters.' });
      if (action === 'signup' && (typeof name !== 'string' || !name.trim() || name.length > 100 || consent !== true)) return res.status(400).json({ error: 'Enter your name and accept account data storage.' });
      const result = action === 'signup'
        ? await db.auth.signUp({ email: email.trim().toLowerCase(), password, options: { data: { full_name: name.trim(), library_member: true, data_consent_at: new Date().toISOString(), consent_version: '2026-12-28', marketing_consent: updates === true } } })
        : await db.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (result.error) return res.status(400).json({ error: action === 'login' ? 'Unable to sign in. Check your details and confirm your email if required.' : 'Unable to create this account. Try signing in, or try again later.' });
      if (!result.data.session) return res.status(200).json({ message: 'Check your email to confirm your account, then return here to sign in.' });
      return res.status(200).json({ token: result.data.session.access_token });
    }
    const token = req.headers.authorization?.replace(/^Bearer /, '');
    if (!token) return res.status(401).json({ error: 'Please sign in to continue.' });
    const { data: { user }, error } = await db.auth.getUser(token);
    if (error || !user) return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    if (req.method === 'DELETE') {
      const result = await db.auth.admin.deleteUser(user.id);
      if (result.error) throw result.error;
      return res.status(200).json({ ok: true });
    }
    if (req.method === 'PUT') {
      if (!Number.isInteger(body.page) || body.page < 1 || body.page > 42) return res.status(400).json({ error: 'Invalid page number.' });
      const result = await db.auth.admin.updateUserById(user.id, { user_metadata: { library_page: body.page, library_page_updated_at: new Date().toISOString() } });
      if (result.error) throw result.error;
      return res.status(200).json({ ok: true });
    }
    const savedPage = user.user_metadata?.library_page;
    return res.status(200).json({ name: user.user_metadata?.full_name || 'Reader', page: Number.isInteger(savedPage) && savedPage >= 1 && savedPage <= 42 ? savedPage : 1 });
  } catch {
    return res.status(500).json({ error: 'We could not save or load your library data. Please try again.' });
  }
}
