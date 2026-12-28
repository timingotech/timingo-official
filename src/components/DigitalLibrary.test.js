import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import DigitalLibrary from './DigitalLibrary';

const response = (data, ok = true) => ({ ok, status: ok ? 200 : 503, json: async () => data });
const originalFetch = global.fetch;
beforeEach(() => { sessionStorage.clear(); global.fetch = jest.fn(); });
afterEach(() => { global.fetch = originalFetch; });
function open() { render(<HelmetProvider><MemoryRouter><DigitalLibrary /></MemoryRouter></HelmetProvider>); }
function requestCode() {
  fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Reader' } });
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'reader@example.com' } });
  fireEvent.click(screen.getByLabelText(/I agree to TimingoTech storing/));
  fireEvent.click(screen.getByRole('button', { name: 'Send my sign-in code' }));
}
test('email request leads to code entry, verification and the signed-in library', async () => {
  global.fetch
    .mockResolvedValueOnce(response({ sent: true, codeLength: 8, message: 'Code sent.' }))
    .mockResolvedValueOnce(response({ token: 'verified-session' }))
    .mockResolvedValueOnce(response({ name: 'Reader', page: 1 }));
  open();
  expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
  requestCode();
  const code = await screen.findByLabelText('Sign-in code');
  expect(code).toHaveAttribute('maxLength', '8');
  expect(screen.getByText('reader@example.com')).toBeInTheDocument();
  fireEvent.change(code, { target: { value: '12345678' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify code & open my library' }));
  expect(await screen.findByText('Welcome, Reader.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Delete my account/ })).not.toBeInTheDocument();
  expect(JSON.parse(global.fetch.mock.calls[1][1].body)).toMatchObject({ action: 'verify-code', code: '12345678', email: 'reader@example.com', consent: true });
  expect(sessionStorage.getItem('timingo-library-session')).toBe('verified-session');
});
test('a sending failure stays on the email form and shows the actual error', async () => {
  global.fetch.mockResolvedValueOnce(response({ error: 'Email delivery is unavailable.' }, false));
  open(); requestCode();
  expect(await screen.findByText('Email delivery is unavailable.')).toBeInTheDocument();
  expect(screen.queryByLabelText('Sign-in code')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Email address')).toHaveValue('reader@example.com');
});
test('a wrong code keeps the code form open without signing in', async () => {
  global.fetch
    .mockResolvedValueOnce(response({ sent: true, codeLength: 8 }))
    .mockResolvedValueOnce(response({ error: 'That code is incorrect or expired.' }, false));
  open(); requestCode();
  fireEvent.change(await screen.findByLabelText('Sign-in code'), { target: { value: '00000000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Verify code & open my library' }));
  expect(await screen.findByText('That code is incorrect or expired.')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByLabelText('Sign-in code')).toBeEnabled());
  expect(sessionStorage.getItem('timingo-library-session')).toBeNull();
});
