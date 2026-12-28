# TimingoTech Digital Income Library

The existing React site now includes `/digital-income`, linked from the Products menu.

## Activate the backend

1. No additional database migration is required. Reading bookmarks use Supabase Auth account metadata.
2. Set server-only `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` in the hosting environment. Never prefix the service key with `REACT_APP_`.
3. Configure Supabase Auth's Site URL for the production domain. If email confirmation is enabled, configure its confirmation email and delivery settings. Readers confirm their email and then return to `/digital-income` to sign in.
4. Deploy the existing application and its `api/library.js` function together. The React development server alone does not run this Vercel function; use Vercel's development runtime to test the full account flow locally.

## Data and behavior

- Supabase Auth stores account email, credentials, full name, account-data consent timestamp/version and optional marketing consent. Marketing is unchecked by default. This page does not enroll readers in a mailing provider.
- Supabase Auth account metadata also stores `library_page` and `library_page_updated_at`. The server verifies the bearer token and updates only that authenticated user's account.
- Access tokens live in session storage, expire according to Supabase's settings, and are cleared on sign-out. Readers sign in again after expiry; refresh tokens are not stored.
- Readers explicitly save their page; native PDF viewer scrolling cannot update the bookmark automatically.
- Account deletion removes the Auth user together with saved progress in account metadata. Downloads remain on the reader's device.
- Original PDFs are copied unchanged to `public/books`. Workbook fields remain intact. Workbook answers are saved in the reader's downloaded file, not uploaded to the site.
- PDF URLs are public static assets: the account gate controls the library experience, not file confidentiality or DRM. Do not treat these files as protected paid content.

## Launch verification

Check signup (including confirmation email if enabled), sign-in, bookmark saving across sign-ins, both PDF downloads, workbook fill-and-save in a PDF reader, sign-out and deletion with a disposable account. Check the embedded reader on desktop and mobile; direct-open and download links provide fallbacks where embedding is unsupported.

For public launch, configure Supabase Auth rate limits and CAPTCHA according to expected traffic. Confirm the privacy text matches TimingoTech's actual data handling and retention practices.
