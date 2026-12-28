import { createContext, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';

const Context = createContext({ settings: null, loading: false, error: '', refresh: async () => {} });
export const SITE_PAGES = { home: '/', about: '/about', services: '/services', contact: '/contact', projects: '/projects', support: '/support', timingoflow: '/timingoflow', complicheck: '/complicheck', jobs: '/jobs' };
export function sitePageRoutes(site) { return { ...SITE_PAGES, ...Object.fromEntries(Object.keys(site?.pages || {}).filter(key => !SITE_PAGES[key] && /^[a-z][a-z0-9-]{1,60}$/.test(key)).map(key => [key, `/${key}`])) }; }
export function SiteProvider({ children }) {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  async function refresh() {
    try {
      const response = await fetch('/api/library?view=settings', { cache: 'no-store' });
      if (!response.ok) throw new Error('Website settings are temporarily unavailable.');
      const result = await response.json();
      setSettings(result.settings); setError('');
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { refresh(); }, []);
  return <Context.Provider value={{ settings, loading, error, refresh }}>{children}</Context.Provider>;
}
export function useSiteSettings() { return useContext(Context); }
export function useSiteContent() { return useContext(Context).settings?.site || { pages: {} }; }
function Content({ text }) {
  return <>{text.split(/\r?\n/).map((line, index) => {
    if (line.startsWith('### ')) return <h3 key={index}>{line.slice(4)}</h3>;
    if (line.startsWith('## ')) return <h2 key={index}>{line.slice(3)}</h2>;
    if (line.startsWith('# ')) return <h1 key={index}>{line.slice(2)}</h1>;
    if (line.startsWith('- ')) return <p key={index}>• {line.slice(2)}</p>;
    return line ? <p key={index}>{line}</p> : <br key={index} />;
  })}</>;
}
export function ManagedSitePage({ children }) {
  const { pathname } = useLocation();
  const site = useSiteContent();
  const routes = sitePageRoutes(site);
  const slug = Object.keys(routes).find(key => routes[key] === pathname);
  const page = site.pages?.[slug];
  if (page?.enabled === false) return <main className="managed-site-page"><h1>This page is temporarily unavailable.</h1><p>Please return later or contact {site.supportEmail || 'team@timingotech.com'}.</p></main>;
  if (page?.content) return <main className="managed-site-page"><Helmet><title>{page.title || slug} | TimingoTech</title><meta name="description" content={page.description || ''} /></Helmet><Content text={page.content} /></main>;
  return children;
}
