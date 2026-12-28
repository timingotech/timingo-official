import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { useSiteSettings, SITE_PAGES, sitePageRoutes } from '../siteContent';
import './SiteAdmin.css';

const TOKEN_KEY = 'timingo-admin-session';
function Field({ label, value, onChange, type = 'text', multiline = false, hint, ...inputProps }) {
  return <label className="admin-field"><span>{label}</span>{multiline ? <textarea value={value ?? ''} onChange={e => onChange(e.target.value)} rows={5} /> : <input {...inputProps} type={type} value={value ?? ''} onChange={e => onChange(type === 'number' ? Number(e.target.value) : e.target.value)} />} {hint && <small>{hint}</small>}</label>;
}
function Toggle({ label, checked, onChange, disabled = false }) { return <label className="admin-toggle"><input type="checkbox" disabled={disabled} checked={!!checked} onChange={e => onChange(e.target.checked)} /><span>{label}</span></label>; }
function csvCell(value) { const text = String(value ?? ''); return `"${(/^[=+\-@\t\r]/.test(text) ? "'" : '') + text.replaceAll('"', '""')}"`; }

export default function SiteAdmin() {
  const { refresh } = useSiteSettings();
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || '');
  const [data, setData] = useState(null);
  const [draft, setDraft] = useState(null);
  const [tab, setTab] = useState('overview');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeLength, setCodeLength] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [selected, setSelected] = useState(null);
  const [deleteEmail, setDeleteEmail] = useState('');
  const [pageSlug, setPageSlug] = useState('home');
  const [dirty, setDirty] = useState(false);
  const [inbox, setInbox] = useState([]);
  const [newPageSlug, setNewPageSlug] = useState('');

  function logout() { sessionStorage.removeItem(TOKEN_KEY); setToken(''); setData(null); setDraft(null); setCode(''); setCodeLength(0); setMessage(''); setSelected(null); }
  async function api(method, body, admin = true, session = token, section = '') {
    const response = await fetch(`/api/library${admin ? '?view=admin' : ''}${section ? `&section=${section}` : ''}`, { method, headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), cache: 'no-store' });
    const result = await response.json().catch(() => ({ error: 'The server could not be reached.' }));
    if (!response.ok) { if (admin && [401, 403].includes(response.status)) logout(); throw new Error(result.error || 'Request failed.'); }
    return result;
  }
  async function load(session = token, resetDraft = true) {
    const result = await api('GET', null, true, session);
    setData(result); if (resetDraft) { setDraft(result.settings); setDirty(false); }
  }
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setBusy(true);
    load(token).catch(error => { if (!cancelled) setMessage(error.message); }).finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
    // A new verified token opens a fresh administrator session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
  useEffect(() => { if (!cooldown) return; const timer = setTimeout(() => setCooldown(n => Math.max(0, n - 1)), 1000); return () => clearTimeout(timer); }, [cooldown]);
  async function loadInbox() {
    setBusy(true);
    try { const result = await api('GET', null, true, token, 'inbox'); setInbox(result.submissions); }
    catch (error) { setMessage(error.message); } finally { setBusy(false); }
  }
  useEffect(() => { if (tab === 'inbox' && token) loadInbox(); }, [tab, token]); // eslint-disable-line react-hooks/exhaustive-deps
  async function setSubmission(record, status) {
    setBusy(true);
    try { await api('PUT', { action: 'submission', kind: record.kind, id: record.id, status }); setInbox(current => current.map(item => item.id === record.id ? { ...item, status } : item)); setMessage('Inquiry updated.'); }
    catch (error) { setMessage(error.message); } finally { setBusy(false); }
  }
  useEffect(() => {
    if (!dirty) return;
    const warn = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  async function sendCode(event) {
    event?.preventDefault(); setBusy(true); setMessage('');
    try {
      const result = await api('POST', { action: 'request-code', mode: 'admin', email }, false);
      if (!result.sent) throw new Error('The code could not be sent.');
      setCodeLength(result.codeLength); setCode(''); setCooldown(60); setMessage(`Enter the code sent to ${email}.`);
    } catch (error) { setMessage(error.message); } finally { setBusy(false); }
  }
  async function verify(event) {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      const result = await api('POST', { action: 'verify-code', mode: 'admin', email, code }, false);
      if (!result.token) throw new Error('Could not verify administrator access.');
      sessionStorage.setItem(TOKEN_KEY, result.token); setToken(result.token);
    } catch (error) { setMessage(error.message); } finally { setBusy(false); }
  }
  function update(key, value) { setDraft(current => ({ ...current, [key]: value })); setDirty(true); }
  function updateSite(key, value) { setDraft(current => ({ ...current, site: { ...current.site, [key]: value } })); setDirty(true); }
  function updatePage(key, value) { updateSite('pages', { ...draft.site.pages, [pageSlug]: { ...draft.site.pages?.[pageSlug], [key]: value } }); }
  function addPage() {
    const slug = newPageSlug.trim().toLowerCase();
    if (!/^[a-z][a-z0-9-]{1,60}$/.test(slug) || ['admin', 'api', 'digital-income', 'reminders', 'books'].includes(slug) || SITE_PAGES[slug] || draft.site.pages?.[slug]) { setMessage('Choose an unused address with letters, numbers and hyphens, such as our-team.'); return; }
    updateSite('pages', { ...draft.site.pages, [slug]: { title: 'New page', description: '', content: '# New page\n\nWrite your page content here.', enabled: true } });
    setPageSlug(slug); setNewPageSlug(''); setMessage('Page added to your draft. Edit its content, then publish settings. New pages appear in the Products menu.');
  }
  async function saveSettings(event) {
    event.preventDefault(); setBusy(true); setMessage('');
    try { const result = await api('PUT', { action: 'settings', settings: draft }); setDraft(result.settings); setData(current => ({ ...current, settings: result.settings })); setDirty(false); await refresh(); setMessage('Settings published. Your changes are live.'); }
    catch (error) { setMessage(error.message); } finally { setBusy(false); }
  }
  async function upload(kind, file) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024 || !/\.pdf$/i.test(file.name)) { setMessage('Choose a PDF under 2 MB.'); return; }
    setBusy(true); setMessage('Uploading PDF...');
    try {
      const content = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(',')[1]); reader.onerror = reject; reader.readAsDataURL(file); });
      const result = await api('PUT', { action: 'upload', kind, content });
      update(`${kind}Url`, result.url); setMessage('PDF uploaded. Check its page count, then publish settings to use it.');
    } catch (error) { setMessage(error.message); } finally { setBusy(false); }
  }
  async function saveReader(event) {
    event.preventDefault(); setBusy(true); setMessage('');
    try { await api('PUT', { action: 'reader', userId: selected.id, ...(selected.name.trim() ? { name: selected.name } : {}), page: Number(selected.page), ...(!selected.owner && selected.email !== data.email ? { suspended: selected.suspended, admin: selected.admin } : {}) }); await load(token, false); setSelected(null); setMessage('Reader updated.'); }
    catch (error) { setMessage(error.message); } finally { setBusy(false); }
  }
  async function deleteReader() {
    if (deleteEmail !== selected.email) return;
    setBusy(true); setMessage('');
    try { await api('DELETE', { userId: selected.id }); await load(token, false); setSelected(null); setDeleteEmail(''); setMessage('Reader and account data deleted.'); }
    catch (error) { setMessage(error.message); } finally { setBusy(false); }
  }
  const users = (data?.users || []).filter(user => `${user.name} ${user.email}`.toLowerCase().includes(search.toLowerCase()) && (status === 'all' || (status === 'suspended' ? user.suspended : status === 'pending' ? !user.confirmed : user.confirmed && !user.suspended)));
  function exportReaders() {
    const rows = [['Name', 'Email', 'Created', 'Last sign in', 'Verified', 'Suspended', 'Saved page', 'Marketing consent', 'Data consent at'], ...users.map(u => [u.name, u.email, u.createdAt, u.lastSignIn, u.confirmed, u.suspended, u.page, u.updates, u.consentAt])];
    const url = URL.createObjectURL(new Blob(['\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a'); link.href = url; link.download = 'timingotech-readers.csv'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const nav = [['overview', 'Overview'], ['readers', 'Readers'], ['inbox', 'Website inbox'], ['library', 'Library settings'], ['website', 'Website settings'], ['pages', 'Website pages']];
  return <div className="site-admin"><Helmet><title>Admin | TimingoTech</title><meta name="robots" content="noindex,nofollow" /></Helmet>
    <header className="admin-header"><Link to="/"><img src="/timingotech-brand.png" alt="TimingoTech" /></Link><span>ADMINISTRATION</span><div>{data && <><a href="/digital-income" target="_blank" rel="noreferrer">View library</a><button onClick={logout}>Sign out</button></>}</div></header>
    {!data ? <main className="admin-login"><span className="admin-eyebrow">TIMINGOTECH CONTROL PANEL</span><h1>Welcome back.</h1><p>Sign in with an authorized admin email. Your readers cannot access this panel.</p>{token ? <><p role="status">{message || 'Loading your workspace...'}</p><button onClick={() => load().catch(err => setMessage(err.message))}>Retry</button><button onClick={logout}>Sign out</button></> : codeLength ? <form onSubmit={verify}><Field label={`Code sent to ${email}`} inputMode="numeric" autoComplete="one-time-code" maxLength={codeLength} value={code} onChange={setCode} /><p>Enter the {codeLength}-digit code from your email.</p><button className="admin-primary" disabled={busy || !new RegExp(`^[0-9]{${codeLength}}$`).test(code)}>Verify & open admin</button><button type="button" disabled={busy || cooldown > 0} onClick={sendCode}>{cooldown ? `Resend in ${cooldown}s` : 'Resend code'}</button><button type="button" disabled={busy} onClick={() => { setCodeLength(0); setMessage(''); }}>Change email</button><p role="status">{message}</p></form> : <form onSubmit={sendCode}><Field label="Admin email" type="email" value={email} onChange={setEmail} /><button className="admin-primary" disabled={busy || !email}>{busy ? 'Sending...' : 'Send my sign-in code'}</button><p role="status">{message}</p></form>}</main> : <div className="admin-layout">
      <aside className="admin-sidebar"><p>YOUR WORKSPACE</p><nav>{nav.map(([key, label]) => <button key={key} className={tab === key ? 'active' : ''} onClick={() => { setTab(key); setMessage(''); }}>{label}</button>)}</nav><small>Signed in as<br /><strong>{data.email}</strong></small></aside>
      <main className="admin-main"><div className="admin-page-heading"><div><span className="admin-eyebrow">TIMINGOTECH</span><h1>{nav.find(([key]) => key === tab)?.[1]}</h1></div>{dirty && <span className="admin-unsaved">Unpublished changes</span>}</div><p className="admin-status" role="status">{message}</p>
      {tab === 'overview' && <><div className="admin-stats"><article><span>Library accounts</span><strong>{data.users.length}</strong></article><article><span>Verified readers</span><strong>{data.users.filter(u => u.confirmed).length}</strong></article><article><span>Marketing opt-ins</span><strong>{data.users.filter(u => u.updates).length}</strong></article><article><span>Suspended accounts</span><strong>{data.users.filter(u => u.suspended).length}</strong></article></div><section className="admin-card"><h2>One place to manage TimingoTech.</h2><p>Manage readers, replace your PDFs, publish announcements, edit website pages and control library registration.</p><div className="admin-quick-links">{nav.slice(1).map(([key, label]) => <button key={key} onClick={() => setTab(key)}>{label}</button>)}</div><p><strong>Library:</strong> {data.settings.libraryEnabled ? 'Open' : 'Paused'} · <strong>Registration:</strong> {data.settings.signupEnabled ? 'Open' : 'Paused'}</p><p>Administrator access starts with team@timingotech.com. Access is checked on the server, using the verified email and trusted account roles.</p></section></>}
      {tab === 'readers' && <><div className="admin-table-controls"><input aria-label="Search readers" placeholder="Search names or email addresses" value={search} onChange={e => setSearch(e.target.value)} /><select aria-label="Reader status" value={status} onChange={e => setStatus(e.target.value)}><option value="all">All readers</option><option value="active">Verified & active</option><option value="pending">Pending verification</option><option value="suspended">Suspended</option></select><button disabled={busy} onClick={() => load(token, false).catch(err => setMessage(err.message))}>Refresh</button><button onClick={exportReaders}>Export shown readers</button></div><p>{users.length} accounts shown. {data.truncated && 'Results are limited to the first 5,000 project accounts.'}</p><div className="admin-table-wrap"><table><thead><tr><th>Reader</th><th>Status</th><th>Joined</th><th>Last sign in</th><th>Bookmark</th><th>Updates</th><th>Manage</th></tr></thead><tbody>{users.map(user => <tr key={user.id}><td><strong>{user.name || 'Pending reader'}</strong><small>{user.email}</small>{user.admin && <span className="admin-badge">Admin</span>}</td><td>{user.suspended ? 'Suspended' : user.confirmed ? 'Verified' : 'Pending'}</td><td>{new Date(user.createdAt).toLocaleDateString()}</td><td>{user.lastSignIn ? new Date(user.lastSignIn).toLocaleString() : 'Not yet'}</td><td>{user.page}</td><td>{user.updates ? 'Opted in' : 'No'}</td><td><button onClick={() => { setSelected({ ...user }); setDeleteEmail(''); }}>Edit</button></td></tr>)}</tbody></table>{!users.length && <p className="admin-empty">No readers match these filters.</p>}</div></>}
      {tab === 'inbox' && <><section className="admin-card"><h2>Contact requests, demo inquiries & subscribers</h2><p>The latest 50 saved submissions appear here. Capture starts with this release; previous email-only inquiries remain in your mailbox.</p><button type="button" disabled={busy} onClick={loadInbox}>Refresh inbox</button></section>{inbox.map(record => <article className="admin-card" key={record.id}><div className="admin-editor-heading"><h2>{record.name || record.email}</h2><span className="admin-badge">{record.kind}</span></div><p>{record.email} · {new Date(record.createdAt).toLocaleString()}</p>{record.company && <p>Company: {record.company}</p>}{record.phone && <p>Phone: {record.phone}</p>}{record.industry && <p>Industry: {record.industry}</p>}{record.service_interest && <p>Interest: {record.service_interest}</p>}{record.message && <p style={{ whiteSpace: 'pre-wrap' }}>{record.message}</p>}<label className="admin-field"><span>Inquiry status</span><select disabled={busy} value={record.status} onChange={e => setSubmission(record,e.target.value)}><option value="new">New</option><option value="in-progress">In progress</option><option value="resolved">Resolved</option><option value="archived">Archived</option></select></label></article>)}{!inbox.length && <p>No saved inquiries yet.</p>}</>}
      {selected && tab === 'readers' && <section className="admin-card admin-editor"><div className="admin-editor-heading"><h2>Edit reader</h2><button onClick={() => setSelected(null)}>Close</button></div><p>{selected.email}</p><form onSubmit={saveReader}><div className="admin-form-grid"><Field label="Full name" value={selected.name} onChange={name => setSelected(current => ({ ...current, name }))} /><Field label="Saved page" type="number" value={selected.page} onChange={page => setSelected(current => ({ ...current, page }))} /></div>{!selected.admin && <Toggle label="Suspend this reader's library access" checked={selected.suspended} onChange={suspended => setSelected(current => ({ ...current, suspended }))} />}<Toggle label="Administrator access" disabled={selected.owner || selected.email === data.email} checked={selected.admin} onChange={admin => setSelected(current => ({ ...current, admin, ...(admin ? { suspended: false } : {}) }))} /><p>Account data consent: {selected.consentAt ? new Date(selected.consentAt).toLocaleString() : 'Not yet recorded'}. Marketing consent is controlled by the reader.</p><button className="admin-primary" disabled={busy}>Save reader</button></form>{!selected.admin && <div className="admin-danger"><h3>Delete reader permanently</h3><p>This removes the account and saved profile. Type the reader's email to confirm.</p><input aria-label="Confirm reader email for deletion" value={deleteEmail} onChange={e => setDeleteEmail(e.target.value)} /><button disabled={busy || deleteEmail !== selected.email} onClick={deleteReader}>Delete reader</button></div>}</section>}
      {draft && ['library', 'website', 'pages'].includes(tab) && <form onSubmit={saveSettings}>
        {tab === 'library' && <><section className="admin-card"><h2>Access & announcements</h2><Toggle label="Library is open" checked={draft.libraryEnabled} onChange={v => update('libraryEnabled', v)} /><Toggle label="Accept new registrations" checked={draft.signupEnabled} onChange={v => update('signupEnabled', v)} /><Toggle label="Show PDF download buttons" checked={draft.downloadsEnabled} onChange={v => update('downloadsEnabled', v)} /><p>Download controls change the interface. Existing public PDF links remain accessible.</p><Field label="Library announcement" value={draft.announcement} onChange={v => update('announcement', v)} /><Field label="Support email" type="email" value={draft.supportEmail} onChange={v => update('supportEmail', v)} /></section><section className="admin-card"><h2>Library content & branding</h2><div className="admin-form-grid">{[['title','Library title'],['heroTitle','Main headline'],['heroAccent','Highlighted headline'],['logoUrl','Logo URL']].map(([key,label]) => <Field key={key} label={label} value={draft[key]} onChange={v => update(key,v)} />)}<Field label="Primary color" type="color" value={draft.primaryColor} onChange={v => update('primaryColor',v)} /><Field label="Accent color" type="color" value={draft.accentColor} onChange={v => update('accentColor',v)} /></div><Field label="Introduction" multiline value={draft.description} onChange={v => update('description',v)} /></section><section className="admin-card"><h2>Books & downloads</h2>{[['book','Playbook'],['workbook','Workbook']].map(([key,label]) => <div className="admin-resource" key={key}><h3>{label}</h3><div className="admin-form-grid"><Field label={`${label} title`} value={draft[`${key}Title`]} onChange={v => update(`${key}Title`,v)} /><Field label="Page count" type="number" value={draft[`${key}Pages`]} onChange={v => update(`${key}Pages`,v)} /></div><Field label="PDF URL" value={draft[`${key}Url`]} onChange={v => update(`${key}Url`,v)} /><label className="admin-upload">Upload replacement PDF (under 2 MB)<input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={e => upload(key,e.target.files[0])} /></label><a href={draft[`${key}Url`]} target="_blank" rel="noreferrer">Preview current PDF</a></div>)}</section></>}
        {tab === 'website' && <section className="admin-card"><h2>Website branding & contact</h2><Field label="Website announcement" value={draft.site.announcement} onChange={v => updateSite('announcement',v)} hint="Shown across the main website." /><Field label="Navigation logo URL" value={draft.site.logoUrl} onChange={v => updateSite('logoUrl',v)} hint="Leave blank to keep the existing website logo." /><Field label="Website support email" type="email" value={draft.site.supportEmail} onChange={v => updateSite('supportEmail',v)} /><Field label="Footer description" multiline value={draft.site.footerText} onChange={v => updateSite('footerText',v)} hint="Leave blank to retain the original footer copy." /><p>These public contact settings change displayed website details. Email sender credentials and notification recipients remain in the secure deployment configuration.</p></section>}
        {tab === 'pages' && <section className="admin-card"><h2>Page content & visibility</h2><div className="admin-form-grid"><Field label="New page address" value={newPageSlug} onChange={setNewPageSlug} hint="For example: our-team. The address becomes timingotech.com/our-team." /><div><button type="button" onClick={addPage} disabled={busy || !newPageSlug}>Add new page</button></div></div><label className="admin-field"><span>Choose a page</span><select value={pageSlug} onChange={e => setPageSlug(e.target.value)}>{Object.entries(sitePageRoutes(draft.site)).map(([key,path]) => <option key={key} value={key}>{key === 'home' ? 'Home' : key} ({path})</option>)}</select></label><Toggle label="Publish this page and show its navigation links" checked={draft.site.pages?.[pageSlug]?.enabled !== false} onChange={v => updatePage('enabled',v)} /><Field label="Main heading" value={draft.site.pages?.[pageSlug]?.title || ''} onChange={v => updatePage('title',v)} hint="Leave blank to retain the existing heading." /><Field label="Introduction" multiline value={draft.site.pages?.[pageSlug]?.description || ''} onChange={v => updatePage('description',v)} hint="Leave blank to retain the existing introduction." /><Field label="Full custom page content (optional)" multiline value={draft.site.pages?.[pageSlug]?.content || ''} onChange={v => updatePage('content',v)} hint="Replaces the entire existing page, including its forms. Use #, ## or ### for headings, - for bullets, and blank lines between paragraphs. Leave empty to keep the original page layout and functionality." /><a href={sitePageRoutes(draft.site)[pageSlug]} target="_blank" rel="noreferrer">View published page</a></section>}
        <div className="admin-publish"><span>{dirty ? 'Your changes are not live yet.' : 'All settings are published.'}</span><button type="button" disabled={busy || !dirty} onClick={() => { setDraft(data.settings); setDirty(false); setMessage('Changes discarded.'); }}>Discard changes</button><button className="admin-primary" disabled={busy || !dirty}>{busy ? 'Working...' : 'Publish settings'}</button></div>
      </form>}
      </main></div>}
  </div>;
}
