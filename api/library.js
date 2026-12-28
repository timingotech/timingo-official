import { createClient } from '@supabase/supabase-js';
import { DEFAULT_SETTINGS, loadSettings, isAdmin, ownerEmails } from '../serverlib/library-config.js';
import adminHandler from '../serverlib/library-admin.js';

// Best-effort warm-instance throttle; OTP validity and one-time use are enforced by Supabase.
const requests = new Map();

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(req.method)) return res.status(405).json({ error: 'Method not allowed' });
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) return res.status(503).json({ error: 'The library is being prepared. Please try again later.' });
  const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  try {
    const body = req.body || {};
    if (req.method === 'GET' && req.query?.view === 'settings') {
      const settings = await loadSettings(db);
      return res.status(200).json({ settings: Object.fromEntries(Object.keys(DEFAULT_SETTINGS).map(key => [key, settings[key]])) });
    }
    if (req.method === 'POST') {
      const { action, email, name, consent, updates, mode, code } = body;
      if (!['request-code', 'verify-code'].includes(action)) return res.status(400).json({ error: 'Refresh this page to use email-code sign in.' });
      if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return res.status(400).json({ error: 'Enter a valid email address.' });
      if (!['signup', 'login', 'admin'].includes(mode)) return res.status(400).json({ error: 'Choose create account or sign in.' });
      if (mode === 'signup' && (typeof name !== 'string' || !name.trim() || name.length > 100 || consent !== true)) return res.status(400).json({ error: 'Enter your name and accept account data storage.' });
      const address = email.trim().toLowerCase();
      if (action === 'request-code' && mode !== 'admin') {
        const settings = await loadSettings(db);
        if (!settings.libraryEnabled) return res.status(503).json({ error: 'The library is temporarily paused. Please return later.' });
        if (mode === 'signup' && !settings.signupEnabled) return res.status(403).json({ error: 'New registrations are currently paused. Existing readers can sign in.' });
      }
      if (action === 'request-code') {
        if (!process.env.RESEND_API_KEY) return res.status(503).json({ error: 'Email delivery is unavailable. Please contact team@timingotech.com.' });
        const now = Date.now();
        for (const [key, time] of requests) if (now - time > 60000) requests.delete(key);
        if (requests.has(address)) { res.setHeader('Retry-After', '60'); return res.status(429).json({ error: 'Please wait a minute before requesting another code.' }); }
        if (requests.size > 10000) return res.status(429).json({ error: 'Please try again in a minute.' });
        requests.set(address, now);
        const generated = await db.auth.admin.generateLink({ type: 'magiclink', email: address });
        if (generated.data?.user?.app_metadata?.library_suspended === true) { requests.delete(address); return res.status(403).json({ error: 'This account is suspended. Please contact support.' }); }
        if (mode === 'admin' && !ownerEmails().includes(address) && !isAdmin(generated.data?.user)) { requests.delete(address); return res.status(403).json({ error: 'Administrator access is required.' }); }
        const otp = generated.data?.properties?.email_otp;
        if (generated.error || typeof otp !== 'string' || !/^\d{6,10}$/.test(otp)) {
          requests.delete(address);
          return res.status(503).json({ error: 'We could not prepare your sign-in code. Please try again shortly.' });
        }
        if (generated.data.user?.id && !generated.data.user.app_metadata?.library_requested) {
          const marked = await db.auth.admin.updateUserById(generated.data.user.id, { app_metadata: { ...generated.data.user.app_metadata, library_requested: true } });
          if (marked.error) throw marked.error;
        }
        let sent;
        const signInPage = mode === 'admin' ? 'TimingoTech admin panel' : 'Digital Income Library';
        const signInUrl = `https://timingotech.com/${mode === 'admin' ? 'admin' : 'digital-income'}`;
        try {
          sent = await fetch('https://api.resend.com/emails', {
            method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ from: `TimingoTech <${process.env.FROM_EMAIL || 'team@timingotech.com'}>`, to: [address], subject: `Your TimingoTech ${mode === 'admin' ? 'admin' : 'library'} sign-in code`,
              text: `Your TimingoTech sign-in code is: ${otp}\n\nEnter this code on the ${signInPage} page to continue. It works once. Use only the most recent code you requested. Never share this code. If you did not request it, ignore this email.\n\n${signInUrl}`,
              html: `<div style="font-family:Arial,sans-serif;color:#34034e;max-width:480px;margin:auto;padding:32px"><h2>TimingoTech</h2><h1>Your ${mode === 'admin' ? 'admin panel' : 'library'} is one step away.</h1><p>Enter this code on the ${signInPage} page:</p><p style="font-size:32px;letter-spacing:6px;font-weight:bold;background:#f6effb;padding:20px;text-align:center">${otp}</p><p>This code works once. Use only the most recent code you requested, and never share it.</p><p>If you did not request this email, you can ignore it.</p></div>` }),
            signal: AbortSignal.timeout(7000)
          });
        } catch {
          requests.delete(address);
          return res.status(503).json({ error: 'We could not send your code. Please try again shortly.' });
        }
        const delivery = await sent.json().catch(() => ({}));
        if (!sent.ok || !delivery.id) {
          requests.delete(address);
          console.error('library_email_send_failed', { status: sent.status, reason: delivery.name || 'provider_error' });
          return res.status(503).json({ error: 'Email delivery is unavailable. Please contact team@timingotech.com or try again later.' });
        }
        return res.status(200).json({ sent: true, codeLength: otp.length, message: 'Your sign-in code has been sent. Enter it below to open your library.' });
      }
      if (typeof code !== 'string' || !/^\d{6,10}$/.test(code.trim())) return res.status(400).json({ error: 'Enter the complete code from your email.' });
      const verified = await db.auth.verifyOtp({ email: address, token: code.trim(), type: 'email' });
      if (verified.error || !verified.data.session || !verified.data.user) return res.status(400).json({ error: 'That code is incorrect or expired. Use the latest email, or request a new code.' });
      if (verified.data.user.app_metadata?.library_suspended === true) return res.status(403).json({ error: 'This account is suspended. Please contact support.' });
      if (mode === 'admin') {
        if (!isAdmin(verified.data.user)) return res.status(403).json({ error: 'Administrator access is required.' });
        return res.status(200).json({ token: verified.data.session.access_token });
      }
      const settings = await loadSettings(db);
      if (!settings.libraryEnabled || (mode === 'signup' && !settings.signupEnabled)) return res.status(403).json({ error: 'Library registration or access is currently paused.' });
      if (mode === 'signup') {
        const saved = await db.auth.admin.updateUserById(verified.data.user.id, { user_metadata: { full_name: name.trim(), library_member: true, data_consent_at: new Date().toISOString(), consent_version: '2026-12-28', marketing_consent: updates === true } });
        if (saved.error) throw saved.error;
      } else if (!verified.data.user.user_metadata?.library_member) {
        return res.status(400).json({ error: 'Please choose Create account to add your name and accept account data storage, then request a fresh code.' });
      }
      return res.status(200).json({ token: verified.data.session.access_token });
    }
    const token = req.headers.authorization?.replace(/^Bearer /, '');
    if (!token) return res.status(401).json({ error: 'Please sign in to continue.' });
    const { data: { user }, error } = await db.auth.getUser(token);
    if (error || !user) return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    if (req.query?.view === 'admin') return await adminHandler(req, res, db, user);
    if (req.method === 'DELETE') return res.status(405).json({ error: 'Please contact support to request account deletion.' });
    if (user.app_metadata?.library_suspended) return res.status(403).json({ error: 'This account is suspended. Please contact support.' });
    const settings = await loadSettings(db);
    if (!settings.libraryEnabled && !isAdmin(user)) return res.status(503).json({ error: 'The library is temporarily paused. Please return later.' });
    if (req.method === 'PUT') {
      if (!Number.isInteger(body.page) || body.page < 1 || body.page > settings.bookPages) return res.status(400).json({ error: 'Invalid page number.' });
      const result = await db.auth.admin.updateUserById(user.id, { user_metadata: { library_page: body.page, library_page_updated_at: new Date().toISOString() } });
      if (result.error) throw result.error;
      return res.status(200).json({ ok: true });
    }
    const savedPage = user.user_metadata?.library_page;
    return res.status(200).json({ name: user.user_metadata?.full_name || 'Reader', page: Number.isInteger(savedPage) && savedPage >= 1 && savedPage <= settings.bookPages ? savedPage : 1 });
  } catch {
    return res.status(500).json({ error: 'We could not complete your library request. Please try again.' });
  }
}
