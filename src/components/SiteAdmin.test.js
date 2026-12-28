import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import SiteAdmin from './SiteAdmin';

const response = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const settings = { libraryEnabled: true, signupEnabled: true, downloadsEnabled: true, bookPages: 42, site: { announcement: '', supportEmail: 'team@timingotech.com', logoUrl: '', footerText: '', pages: {} } };
const originalFetch = global.fetch;
beforeEach(() => { sessionStorage.clear(); global.fetch = jest.fn(); });
afterEach(() => { global.fetch = originalFetch; });
function open() { render(<HelmetProvider><MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><SiteAdmin /></MemoryRouter></HelmetProvider>); }
test('admin email-code sign-in opens controls and publishes a page heading', async () => {
  global.fetch.mockResolvedValueOnce(response({ sent: true, codeLength: 8 }))
    .mockResolvedValueOnce(response({ token: 'admin-session' }))
    .mockResolvedValueOnce(response({ email: 'team@timingotech.com', settings, users: [] }))
    .mockResolvedValueOnce(response({ settings }));
  open();
  fireEvent.change(screen.getByLabelText('Admin email'), { target: { value: 'team@timingotech.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send my sign-in code' }));
  fireEvent.change(await screen.findByLabelText('Code sent to team@timingotech.com'), { target: { value: '12345678' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify & open admin' }));
  await screen.findByText('One place to manage TimingoTech.');
  fireEvent.click(screen.getAllByRole('button', { name: 'Website pages' })[0]);
  fireEvent.change(screen.getByLabelText(/Main heading/), { target: { value: 'Updated home page' } });
  fireEvent.click(screen.getByRole('button', { name: 'Publish settings' }));
  expect(await screen.findByText('Settings published. Your changes are live.')).toBeInTheDocument();
  const payload = JSON.parse(global.fetch.mock.calls[3][1].body);
  expect(payload.settings.site.pages.home.title).toBe('Updated home page');
  expect(global.fetch.mock.calls[3][1].headers.Authorization).toBe('Bearer admin-session');
});
test('unauthorized sessions cannot see controls', async () => {
  sessionStorage.setItem('timingo-admin-session', 'reader-session');
  global.fetch.mockResolvedValueOnce(response({ error: 'Administrator access is required.' }, 403));
  open();
  expect(await screen.findByText('Administrator access is required.')).toBeInTheDocument();
  expect(screen.queryByText('One place to manage TimingoTech.')).not.toBeInTheDocument();
  expect(sessionStorage.getItem('timingo-admin-session')).toBeNull();
});
