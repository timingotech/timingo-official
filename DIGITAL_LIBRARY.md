# TimingoTech Digital Income Library

The existing React site now includes `/digital-income`, linked from the Products menu.

## Activate the backend

1. No additional database migration is required. Reading bookmarks use Supabase Auth account metadata.
2. Set server-only `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` in the hosting environment. Never prefix the service key with `REACT_APP_`.
3. Set a valid server-only `RESEND_API_KEY` and a verified `FROM_EMAIL` sender (default `team@timingotech.com`). The server generates a Supabase email OTP and sends the numeric code through Resend. It returns a sending error if the provider rejects the email, rather than claiming delivery succeeded.
4. Deploy the existing application and its `api/library.js` function together. The React development server alone does not run this Vercel function; use Vercel's development runtime to test the full account flow locally.

## Data and behavior

- Readers enter their name/email and consent, request a code, then enter the emailed code to open the library. Returning readers use their email and a fresh code. No password is required. Code length follows the Supabase project configuration. Supabase enforces code validity and one-time use.
- Supabase Auth stores account email, full name, account-data consent timestamp/version and optional marketing consent. Profile data is committed only after verification. Marketing is unchecked by default. This page does not enroll readers in a mailing provider.
- Resend handles transactional code emails. A provider acceptance response does not guarantee inbox placement; inspect its delivery events when diagnosing missing mail. The UI supports resend after 60 seconds and changing the email address. The server has a best-effort 60-second warm-instance sending throttle; use platform rate limiting for distributed abuse protection.
- Supabase Auth account metadata also stores `library_page` and `library_page_updated_at`. The server verifies the bearer token and updates only that authenticated user's account.
- Access tokens live in session storage, expire according to Supabase's settings, and are cleared on sign-out. Readers sign in again after expiry; refresh tokens are not stored.
- Readers explicitly save their page; native PDF viewer scrolling cannot update the bookmark automatically.
- Reader-facing account deletion controls are removed. Readers contact support for deletion requests; administrators can delete a reader and their saved profile from the protected panel. Downloads remain on the reader's device.
- Original PDFs are copied unchanged to `public/books`. Workbook fields remain intact. Workbook answers are saved in the reader's downloaded file, not uploaded to the site.
- PDF URLs are public static assets: the account gate controls the library experience, not file confidentiality or DRM. Do not treat these files as protected paid content.

## Launch verification

Check requesting a code, actual email delivery, wrong-code rejection, successful verification, single-use rejection, returning-reader sign-in, bookmark saving across sign-ins, both PDF downloads, workbook fill-and-save in a PDF reader, sign-out and deletion with a disposable account. Check the embedded reader on desktop and mobile; direct-open and download links provide fallbacks where embedding is unsupported.

For public launch, configure Supabase Auth rate limits and CAPTCHA according to expected traffic. Confirm the privacy text matches TimingoTech's actual data handling and retention practices.

## Website and library administration

Open `/admin` and sign in by email code. The default owner is `team@timingotech.com`. Override owners through the server-only comma-separated `LIBRARY_ADMIN_EMAILS` environment variable. Owners and the current administrator cannot remove their own access through the panel. Delegated administrator access is stored in Supabase Auth `app_metadata.library_admin`, never in user-editable metadata. The admin API verifies identity on every request.

The panel supports:

- Reader search and status filters, CSV export of shown records, name/bookmark edits, suspension, delegation of admin access and explicit confirmed deletion.
- Library registration and access switches, announcements, headings, introduction, logo URL, theme colors, support email, book titles, page counts and PDF replacement uploads under 2 MB.
- Main website announcement, navigation logo, displayed support email and footer description.
- Headings and introductions on Home, About, Services, Contact, Support, Projects, TimingoFlow, CompliCheck and Jobs.
- Page visibility controls, complete replacement page content, and new custom pages (up to 50 managed pages). New pages appear in the Products menu. Plain text supports heading markers and bullets; arbitrary HTML/scripts are not executed. Full replacement content replaces the original layout including its forms; blank content preserves the existing application page.
- A private inbox for the newest 50 contact, demo and newsletter submissions captured after this release. Inquiry status can be changed to new, in-progress, resolved or archived. Earlier email-only submissions are not backfilled.

Changes are drafts until **Publish settings** is clicked. Uploading a replacement PDF updates the draft link; publishing makes it the reader's resource. Disabling download buttons does not revoke existing public PDF URLs.

Settings live in private Supabase Storage bucket `timingotech-library-config`. New inquiries live in private bucket `timingotech-site-submissions`. Uploaded replacement PDFs live in public bucket `timingotech-library-files`. Buckets are created by the server service role; no SQL migration or client storage policies are required. Public settings responses exclude editor identity and private records.

The panel controls website content and library operations. Hosting, billing, payment verification, API credentials, server code, notification recipients, and third-party provider settings remain in their existing secure configuration. Changing the public support email does not change the verified transactional sender or email notification recipient. Existing functional tools keep their application behavior unless their entire page is replaced with custom content.
