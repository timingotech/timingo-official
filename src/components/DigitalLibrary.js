import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { BookOpen, Download, Check, LogOut, Bookmark, FileText } from 'lucide-react';
import './DigitalLibrary.css';

const BOOK = '/books/digital-income-playbook.pdf';
const WORKBOOK = '/books/digital-income-workbook.pdf';
const KEY = 'timingo-library-session';

export default function DigitalLibrary() {
  const [token, setToken] = useState(() => sessionStorage.getItem(KEY) || '');
  const [reader, setReader] = useState(null);
  const [mode, setMode] = useState('signup');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [page, setPage] = useState(1);
  const [readingPage, setReadingPage] = useState(1);
  const [tab, setTab] = useState('book');
  const [deleting, setDeleting] = useState(false);

  function logout() {
    sessionStorage.removeItem(KEY);
    setToken(''); setReader(null); setMessage(''); setDeleting(false);
  }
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
      const result = await request('POST', { action: mode, name: form.get('name'), email: form.get('email'), password: form.get('password'), consent: form.get('consent') === 'on', updates: form.get('updates') === 'on' });
      if (result.token) { sessionStorage.setItem(KEY, result.token); setToken(result.token); }
      else setMessage(result.message);
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  async function savePage(event) {
    event.preventDefault(); setBusy(true); setMessage('');
    try { await request('PUT', { page: Number(page) }); setReadingPage(Number(page)); setMessage(`Page ${page} saved. You can continue here next time.`); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  async function deleteAccount() {
    setBusy(true);
    try { await request('DELETE'); logout(); setMessage('Your account and saved reading progress have been deleted.'); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }

  return <div className="income-library">
    <Helmet><title>Digital Income Library | TimingoTech</title><meta name="description" content="Join the TimingoTech Digital Income Library. Read the 42-page playbook online and download your fillable action workbook." /></Helmet>
    <header className="library-header"><Link className="library-brand" to="/"><img src="/timingotech-brand.png" alt="TimingoTech" width="240" height="64" /><small>THE DIGITAL INCOME LIBRARY</small></Link><div>{reader ? <button className="library-text-button" onClick={logout}><LogOut size={16} /> Sign out</button> : <button className="library-text-button" onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); document.getElementById('library-account')?.scrollIntoView({ behavior: 'smooth' }); }}>{mode === 'login' ? 'Create an account' : 'Already a member? Sign in'}</button>}</div></header>
    {reader ? <main className="library-dashboard">
      <div className="library-welcome"><p className="library-eyebrow">YOUR PERSONAL LIBRARY</p><h1>Welcome, {reader.name}.</h1><p>Make time to learn. Then put one idea into action.</p></div>
      <div className="library-toolbar"><div className="library-tabs" aria-label="Choose a document"><button aria-pressed={tab === 'book'} onClick={() => setTab('book')}><BookOpen size={18} /> Playbook</button><button aria-pressed={tab === 'workbook'} onClick={() => setTab('workbook')}><FileText size={18} /> Workbook</button></div><a className="library-download" href={tab === 'book' ? BOOK : WORKBOOK} download><Download size={17} /> Download {tab === 'book' ? 'book' : 'fillable PDF'}</a></div>
      {tab === 'book' ? <form id="library-bookmark" action="/api/library" method="post" data-tracking-method="PUT" className="library-progress" onSubmit={savePage}><Bookmark size={18} /><label htmlFor="reading-page">Save my place at page</label><input id="reading-page" type="number" min="1" max="42" required value={page} onChange={event => setPage(event.target.value)} /><span>of 42</span><button disabled={busy}>Save & open page</button><small>Update this bookmark when you finish reading.</small></form> : <p className="library-note">17 pages to help you put your ideas to work. For reliable form filling and saving, download the original workbook and open it in a PDF reader. Your workbook answers stay in your downloaded file.</p>}
      <div role="status" className="library-message">{message}</div>
      <iframe key={`${tab}-${readingPage}`} className="library-reader" title={tab === 'book' ? 'The Digital Income Playbook' : 'Digital Income Action Workbook'} src={tab === 'book' ? `${BOOK}#page=${readingPage}` : WORKBOOK} />
      <p className="library-note">Reader not displaying? <a href={tab === 'book' ? BOOK : WORKBOOK} target="_blank" rel="noreferrer">Open the PDF in a new tab</a> or use the download button above.</p>
      <div className="library-account-settings">{deleting ? <><p>Delete your account and reading progress permanently?</p><button disabled={busy} onClick={deleteAccount}>Yes, delete my account</button><button onClick={() => setDeleting(false)}>Cancel</button></> : <button onClick={() => setDeleting(true)}>Delete my account and data</button>}</div>
    </main> : <main>
      <section className="library-hero"><div className="library-intro"><p className="library-eyebrow"><span /> LEARN. BUILD. TAKE ACTION.</p><h1>Your next chapter<br />starts with a<br /><em>digital skill.</em></h1><p className="library-description">A practical place to begin your digital income journey. Get the TimingoTech playbook, turn the lessons into a plan, and take your first step.</p><div className="library-benefits"><span><Check size={17} /> Read online, at your pace</span><span><Check size={17} /> Download and keep your copies</span><span><Check size={17} /> Put ideas to work with fillable worksheets</span></div><div className="library-book-display"><div className="library-book-cover"><span>TIMINGOTECH</span><div>THE<br />DIGITAL<br /><strong>INCOME</strong><br />PLAYBOOK</div><small>LEARN A SKILL. BUILD YOUR PATH.</small></div><div className="library-book-caption"><BookOpen /><strong>One library.<br />Your starting point.</strong><p>42-page playbook<br />+ 17-page action workbook</p></div></div></div>
      <section className="library-signup" id="library-account"><div className="library-form-icon"><BookOpen size={25} /></div><p className="library-eyebrow">THE TIMINGOTECH COMMUNITY</p><h2>{mode === 'signup' ? 'Start your next chapter.' : 'Good to see you again.'}</h2><p>{mode === 'signup' ? 'Create your free account to open your library.' : 'Sign in to return to your books and bookmark.'}</p><div className="library-form-tabs"><button aria-pressed={mode === 'signup'} onClick={() => { setMode('signup'); setMessage(''); }}>Create account</button><button aria-pressed={mode === 'login'} onClick={() => { setMode('login'); setMessage(''); }}>Sign in</button></div>
      {token ? <div><p role="status">{message || 'Opening your library…'}</p><button className="library-primary" onClick={() => window.location.reload()}>Try again</button><button className="library-text-button" onClick={logout}>Back to sign in</button></div> : <form key={mode} id={`library-${mode}`} action="/api/library" method="post" onSubmit={submit}>
        {mode === 'signup' && <label>Full name<input name="name" autoComplete="name" placeholder="Your full name" required maxLength={100} /></label>}
        <label>Email address<input name="email" type="email" autoComplete="email" placeholder="you@example.com" required maxLength={254} /></label><label>Password<input name="password" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} placeholder="At least 8 characters" required minLength={8} maxLength={128} /></label>
        {mode === 'signup' && <><label className="library-checkbox"><input name="consent" type="checkbox" required /><span>I agree to TimingoTech storing my name, email, account details and reading progress to provide my library. <a href="#library-privacy">How we use your data</a></span></label><label className="library-checkbox"><input name="updates" type="checkbox" /><span>Send me occasional TimingoTech news and learning resources. (Optional)</span></label></>}
        <button className="library-primary" disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create my free account' : 'Sign in to my library'}</button><p className="library-message" role="status">{message}</p>
      </form>}<p className="library-form-footnote">Your book and workbook will be waiting inside.</p></section></section>
      <section className="library-included"><p className="library-eyebrow">FROM READING TO DOING</p><h2>A book to guide you. A workbook to move you.</h2><div><article><BookOpen /><h3>The Digital Income Playbook</h3><p>Read all 42 pages in your browser, save your place, or download a copy for offline reading.</p></article><article><FileText /><h3>Your Action Workbook</h3><p>Choose one income path, prepare your proof, find customers and plan your 30-day launch with 17 pages of worksheets.</p></article><article><Bookmark /><h3>Pick up where you left off</h3><p>Your saved page stays with your account. Return whenever you’re ready for the next step.</p></article></div></section>
    </main>}
    <footer className="library-footer" id="library-privacy"><div><strong>Your library. Your data.</strong><p>TimingoTech stores your name, email, consent choices and saved page in Supabase to operate your account. Passwords are managed by Supabase Auth. Marketing is optional. You can delete your account and saved progress from your library. Downloaded PDFs remain on your device.</p></div><p>Questions? <a href="mailto:team@timingotech.com">team@timingotech.com</a></p><Link to="/">© {new Date().getFullYear()} TimingoTech</Link></footer>
  </div>;
}
