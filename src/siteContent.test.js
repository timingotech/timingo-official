import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { ManagedSitePage, SiteProvider } from './siteContent';

const originalFetch = global.fetch;
afterEach(() => { global.fetch = originalFetch; });
function open(pages, path) {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ settings: { site: { pages } } }) });
  render(<HelmetProvider><MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><SiteProvider><ManagedSitePage><p>Original page</p></ManagedSitePage></SiteProvider></MemoryRouter></HelmetProvider>);
}
test('published custom pages render from persistent settings without executing markup', async () => {
  open({ 'our-team': { title: 'Our team', enabled: true, content: '# Our team\n\nMeet the team.\n<script>bad()</script>' } }, '/our-team');
  expect(await screen.findByRole('heading', { name: 'Our team' })).toBeInTheDocument();
  expect(screen.getByText('<script>bad()</script>')).toBeInTheDocument();
  expect(screen.queryByText('Original page')).not.toBeInTheDocument();
});
test('disabled pages show an unavailable message', async () => {
  open({ about: { enabled: false } }, '/about');
  expect(await screen.findByText('This page is temporarily unavailable.')).toBeInTheDocument();
});
