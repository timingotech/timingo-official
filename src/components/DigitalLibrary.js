import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { BookOpen, Download, Check, LogOut, Bookmark, FileText } from 'lucide-react';
import './DigitalLibrary.css';
import { useSiteSettings } from '../siteContent';

const KEY = 'timingo-library-session';

export default function DigitalLibrary() {
  const { settings: config, loading: settingsLoading, error: settingsError } = useSiteSettings();
  const BOOK = config?.bookUrl || '/books/digital-income-playbook.pdf';
  const WORKBOOK = config?.workbookUrl || '/books/digital-income-workbook.pdf';
  const bookPages = config?.bookPages || 42;
  const supportEmail = config?.supportEmail || 'team@timingotech.com';
  const [token, setToken] = useState(() => sessionStorage.getItem(KEY) || '');
  const [reader, setReader] = useState(null);
  const [mode, setMode] = useState('signup');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [page, setPage] = useState(1);
  const [readingPage, setReadingPage] = useState(1);
  const [tab, setTab] = useState('book');
  const [pending, setPending] = useState(null);
  const [cooldown, setCooldown] = useState(0);

  function logout() {
    sessionStorage.removeItem(KEY);
    setToken(''); setReader(null); setMessage(''); setPending(null);
  }
  function changeMode(nextMode) { setMode(nextMode); setPending(null); setMessage(''); }
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown(value => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  async function request(method, body, session = token) {
    const response = await fetch('/api/library', { method, headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = await response.json().catch(() => ({ error: 'The library server is unavailable. Please try again later.' }));
    if (!response.ok) {
      if (response.status === 401) logout();
      throw new Error(data.error || 'Unable to connect. Please try again.');
    }
    return data;
  }
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    request('GET', null, token).then(data => {
      if (!cancelled) { setReader(data); setPage(data.page); setReadingPage(data.page); }
    }).catch(error => { if (!cancelled) setMessage(error.message); });
    return () => { cancelled = true; };
    // The token is the only input to loading the signed-in reader.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function submit(event) {
    event.preventDefault(); setBusy(true); setMessage('');
    const form = new FormData(event.currentTarget);
    try {
      const details = { mode, name: form.get('name'), email: form.get('email').trim(), consent: form.get('consent') === 'on', updates: form.get('updates') === 'on' };
      const result = await request('POST', { ...details, action: 'request-code' });
      if (!result.sent) throw new Error('We could not send your code. Please try again.');
      setPending({ ...details, codeLength: result.codeLength }); setCooldown(60); setMessage(result.message);
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  async function verifyCode(event) {
    event.preventDefault(); setBusy(true); setMessage('');
    const code = new FormData(event.currentTarget).get('code');
    try {
      const result = await request('POST', { ...pending, action: 'verify-code', code });
      if (!result.token) throw new Error('We could not verify your code. Please try again.');
      sessionStorage.setItem(KEY, result.token); setToken(result.token); setPending(null);
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  async function resendCode() {
    setBusy(true); setMessage('');
    try {
      const result = await request('POST', { ...pending, action: 'request-code' });
      if (!result.sent) throw new Error('We could not send your code. Please try again.');
      setPending({ ...pending, codeLength: result.codeLength }); setCooldown(60); setMessage('A new code has been sent. Use the code in the latest email.');
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  async function savePage(event) {
    event.preventDefault(); setBusy(true); setMessage('');
    try { await request('PUT', { page: Number(page) }); setReadingPage(Number(page)); setMessage(`Page ${page} saved. You can continue here next time.`); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }

  return <div className="income-library" style={{ '--brand': config?.primaryColor, '--accent': config?.accentColor }}>
    <Helmet><title>{config?.title || 'Digital Income Library'} | TimingoTech</title><meta name="description" content="Join the TimingoTech Digital Income Library. Read the 42-page playbook online and download your fillable action workbook." /></Helmet>
    <header className="library-header"><Link className="library-brand" to="/"><img src={config?.logoUrl || '/timingotech-brand.png'} alt="TimingoTech" width="240" height="64" /><small>THE DIGITAL INCOME LIBRARY</small></Link><div>{reader ? <button className="library-text-button" onClick={logout}><LogOut size={16} /> Sign out</button> : <button className="library-text-button" disabled={busy} onClick={() => { changeMode(mode === 'login' ? 'signup' : 'login'); document.getElementById('library-account')?.scrollIntoView({ behavior: 'smooth' }); }}>{mode === 'login' ? 'Create an account' : 'Already a member? Sign in'}</button>}</div></header>
    {reader ? <main className="library-dashboard">{config?.announcement && <p className="library-announcement">{config.announcement}</p>}
      <div className="library-welcome"><p className="library-eyebrow">YOUR PERSONAL LIBRARY</p><h1>Welcome, {reader.name}.</h1><p>Make time to learn. Then put one idea into action.</p></div>
      <div className="library-toolbar"><div className="library-tabs" aria-label="Choose a document"><button aria-pressed={tab === 'book'} onClick={() => setTab('book')}><BookOpen size={18} /> Playbook</button><button aria-pressed={tab === 'workbook'} onClick={() => setTab('workbook')}><FileText size={18} /> Workbook</button></div>{config?.downloadsEnabled !== false && <a className="library-download" href={tab === 'book' ? BOOK : WORKBOOK} download><Download size={17} /> Download {tab === 'book' ? 'book' : 'fillable PDF'}</a>}</div>
      {tab === 'book' ? <form id="library-bookmark" action="/api/library" method="post" data-tracking-method="PUT" className="library-progress" onSubmit={savePage}><Bookmark size={18} /><label htmlFor="reading-page">Save my place at page</label><input id="reading-page" type="number" min="1" max={bookPages} required value={page} onChange={event => setPage(event.target.value)} /><span>of {bookPages}</span><button disabled={busy}>Save & open page</button><small>Update this bookmark when you finish reading.</small></form> : <p className="library-note">17 pages to help you put your ideas to work. For reliable form filling and saving, download the original workbook and open it in a PDF reader. Your workbook answers stay in your downloaded file.</p>}
      <div role="status" className="library-message">{message}</div>
      <iframe key={`${tab}-${readingPage}`} className="library-reader" title={tab === 'book' ? config?.bookTitle || 'The Digital Income Playbook' : config?.workbookTitle || 'Digital Income Action Workbook'} src={tab === 'book' ? `${BOOK}#page=${readingPage}` : WORKBOOK} />
      <p className="library-note">Reader not displaying? <a href={tab === 'book' ? BOOK : WORKBOOK} target="_blank" rel="noreferrer">Open the PDF in a new tab</a> or use the download button above.</p>
    </main> : <main>{config?.announcement && <p className="library-announcement">{config.announcement}</p>}{(settingsError || config?.libraryEnabled === false) && <p className="library-announcement" role="status">{settingsError || 'The library is temporarily paused. Please return later.'}</p>}
      <section className="library-hero"><div className="library-intro"><p className="library-eyebrow"><span /> LEARN. BUILD. TAKE ACTION.</p><h1>{config?.heroTitle || 'Your next chapter starts with a'}<br /><em>{config?.heroAccent || 'digital skill.'}</em></h1><p className="library-description">{config?.description || 'A practical place to begin your digital income journey. Get the TimingoTech playbook, turn the lessons into a plan, and take your first step.'}</p><div className="library-benefits"><span><Check size={17} /> Read online, at your pace</span><span><Check size={17} /> Download and keep your copies</span><span><Check size={17} /> Put ideas to work with fillable worksheets</span></div><div className="library-book-display"><div className="library-book-cover"><span>TIMINGOTECH</span><div>THE<br />DIGITAL<br /><strong>INCOME</strong><br />PLAYBOOK</div><small>LEARN A SKILL. BUILD YOUR PATH.</small></div><div className="library-book-caption"><BookOpen /><strong>One library.<br />Your starting point.</strong><p>{bookPages}-page playbook<br />+ {config?.workbookPages || 17}-page action workbook</p></div></div></div>
      <section className="library-signup" id="library-account"><div className="library-form-icon"><BookOpen size={25} /></div><p className="library-eyebrow">THE TIMINGOTECH COMMUNITY</p><h2>{pending ? 'Check your email.' : mode === 'signup' ? 'Start your next chapter.' : 'Good to see you again.'}</h2><p>{pending ? <>Enter the {pending.codeLength}-digit code sent to <strong>{pending.email}</strong>.</> : 'Enter your email. We will send you a sign-in code. No password needed.'}</p><div className="library-form-tabs"><button aria-pressed={mode === 'signup'} disabled={busy} onClick={() => changeMode('signup')}>Create account</button><button aria-pressed={mode === 'login'} disabled={busy} onClick={() => changeMode('login')}>Sign in</button></div>
      {token ? <div><p role="status">{message || 'Opening your library…'}</p><button className="library-primary" onClick={() => window.location.reload()}>Try again</button><button className="library-text-button" onClick={logout}>Back to sign in</button></div> : pending ? <div>
        <form id="library-verify-code" action="/api/library" method="post" onSubmit={verifyCode}>
          <label>Sign-in code<input className="library-code-input" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" autoFocus required pattern={`[0-9]{${pending.codeLength}}`} minLength={pending.codeLength} maxLength={pending.codeLength} placeholder={`${pending.codeLength}-digit code`} /></label>
          <button className="library-primary" disabled={busy}>{busy ? 'Checking...' : 'Verify code & open my library'}</button>
        </form>
        <p className="library-message" role="status">{message}</p>
        <p className="library-note">The email comes from TimingoTech. Check Spam or Junk too. Only the most recent code will work.</p>
        <div className="library-code-actions"><button type="button" disabled={busy || cooldown > 0} onClick={resendCode}>{cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}</button><button type="button" disabled={busy} onClick={() => { setPending(null); setMessage(''); }}>Change email</button></div>
      </div> : <form key={mode} id={`library-${mode}`} action="/api/library" method="post" onSubmit={submit}>
        {mode === 'signup' && <label>Full name<input name="name" autoComplete="name" placeholder="Your full name" required maxLength={100} /></label>}
        <label>Email address<input name="email" type="email" autoComplete="email" placeholder="you@example.com" required maxLength={254} /></label>
        {mode === 'signup' && <><label className="library-checkbox"><input name="consent" type="checkbox" required /><span>I agree to TimingoTech storing my name, email, account details and reading progress to provide my library. <a href="#library-privacy">How we use your data</a></span></label><label className="library-checkbox"><input name="updates" type="checkbox" /><span>Send me occasional TimingoTech news and learning resources. (Optional)</span></label></>}
        <button className="library-primary" disabled={busy || settingsLoading || !!settingsError || config?.libraryEnabled === false || (mode === 'signup' && config?.signupEnabled === false)}>{busy ? 'Sending your code...' : 'Send my sign-in code'}</button><p className="library-message" role="status">{message || (mode === 'signup' && config?.signupEnabled === false ? 'New registrations are paused. Existing readers can sign in.' : '')}</p>
      </form>}<p className="library-form-footnote">Your book and workbook will be waiting inside.</p></section></section>
      <section className="library-included"><p className="library-eyebrow">FROM READING TO DOING</p><h2>A book to guide you. A workbook to move you.</h2><div><article><BookOpen /><h3>{config?.bookTitle || 'The Digital Income Playbook'}</h3><p>Read all {bookPages} pages in your browser and save your place.</p></article><article><FileText /><h3>{config?.workbookTitle || 'Your Action Workbook'}</h3><p>Choose one income path, prepare your proof, find customers and plan your 30-day launch with 17 pages of worksheets.</p></article><article><Bookmark /><h3>Pick up where you left off</h3><p>Your saved page stays with your account. Return whenever you’re ready for the next step.</p></article></div></section>
    </main>}
    <footer className="library-footer" id="library-privacy"><div><strong>Your library. Your data.</strong><p>TimingoTech stores your name, email, consent choices and saved page in Supabase to operate your account. Sign-in codes and sessions are managed by Supabase Auth; verification emails are sent through our email delivery service. Marketing is optional. Contact our support email to request changes to or deletion of your account data. Downloaded PDFs remain on your device.</p></div><p>Questions? <a href={`mailto:${supportEmail}`}>{supportEmail}</a></p><Link to="/">© {new Date().getFullYear()} TimingoTech</Link></footer>
  </div>;
}
