export const DEFAULT_SETTINGS = {
  title: 'Digital Income Library',
  heroTitle: 'Your next chapter starts with a', heroAccent: 'digital skill.',
  description: 'A practical place to begin your digital income journey. Get the TimingoTech playbook, turn the lessons into a plan, and take your first step.',
  announcement: '', supportEmail: 'team@timingotech.com',
  logoUrl: '/timingotech-brand.png', primaryColor: '#780bbd', accentColor: '#9209cc',
  bookTitle: 'The Digital Income Playbook', workbookTitle: 'Your Action Workbook',
  bookUrl: '/books/digital-income-playbook.pdf', workbookUrl: '/books/digital-income-workbook.pdf',
  bookPages: 42, workbookPages: 17, signupEnabled: true, libraryEnabled: true,
  downloadsEnabled: true,
  site: { announcement: '', logoUrl: '', supportEmail: 'team@timingotech.com', footerText: '', pages: {} }
};
const BUCKET = 'timingotech-library-config';
export function ownerEmails() {
  return (process.env.LIBRARY_ADMIN_EMAILS || 'team@timingotech.com').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
}
export function hasAdminRole(user) {
  return !!user?.email_confirmed_at && (ownerEmails().includes(user.email?.toLowerCase()) || user.app_metadata?.library_admin === true);
}
export function isAdmin(user) { return hasAdminRole(user) && user.app_metadata?.library_suspended !== true; }
export async function loadSettings(db) {
  const { data, error } = await db.storage.from(BUCKET).download('settings.json');
  if (error) {
    if (Number(error.statusCode || error.status) === 404 || /not found/i.test(error.message || '')) return { ...DEFAULT_SETTINGS };
    throw new Error('Could not load library settings');
  }
  return { ...DEFAULT_SETTINGS, ...JSON.parse(await data.text()) };
}
function resource(value) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  if (/^\/(?!\/)[a-zA-Z0-9_./% -]+$/.test(value)) return true;
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
}
export function validateSettings(input) {
  if (!input || typeof input !== 'object') throw new Error('Invalid settings');
  const result = {};
  for (const [key, fallback] of Object.entries(DEFAULT_SETTINGS)) {
    const value = input[key] ?? fallback;
    if (key === 'site') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid website settings');
      const site = {};
      for (const field of ['announcement', 'logoUrl', 'supportEmail', 'footerText']) {
        if (typeof value[field] !== 'string' || value[field].length > 2000) throw new Error(`Invalid website ${field}`);
        site[field] = value[field];
      }
      if (site.logoUrl && !resource(site.logoUrl)) throw new Error('Use a site-relative or HTTPS logo URL');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(site.supportEmail)) throw new Error('Enter a valid website support email');
      site.pages = {};
      const slugs = new Set(['home', 'about', 'services', 'contact', 'support', 'projects', 'timingoflow', 'complicheck', 'jobs', ...Object.keys(value.pages || {})]);
      if (slugs.size > 50) throw new Error('The website supports up to 50 managed pages.');
      for (const slug of slugs) {
        if (!/^[a-z][a-z0-9-]{1,60}$/.test(slug) || ['admin', 'api', 'digital-income', 'reminders', 'books'].includes(slug)) throw new Error('Invalid page address.');
        const page = value.pages?.[slug] || {};
        site.pages[slug] = {};
        for (const field of ['title', 'description', 'content']) {
          const text = page[field] || '';
          if (typeof text !== 'string' || text.length > (field === 'content' ? 20000 : 1500)) throw new Error(`Invalid ${slug} ${field}`);
          site.pages[slug][field] = text;
        }
        site.pages[slug].enabled = page.enabled !== false;
      }
      result.site = site;
      continue;
    }
    if (typeof value !== typeof fallback) throw new Error(`Invalid ${key}`);
    if (typeof value === 'string') {
      if (value.length > (key === 'description' ? 1500 : key.endsWith('Url') ? 2048 : 300)) throw new Error(`${key} is too long`);
      if (!value.trim() && key !== 'announcement') throw new Error(`${key} is required`);
    }
    if (key.endsWith('Url') && !resource(value)) throw new Error(`Use a site-relative or HTTPS URL for ${key}`);
    if (key.endsWith('Color') && !/^#[0-9a-f]{6}$/i.test(value)) throw new Error('Choose a valid hex color');
    if (key.endsWith('Pages') && (!Number.isInteger(value) || value < 1 || value > 10000)) throw new Error('Page counts must be between 1 and 10,000');
    if (key === 'supportEmail' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error('Enter a valid support email');
    result[key] = value;
  }
  return result;
}
export async function saveSettings(db, input, user) {
  const settings = validateSettings(input);
  const created = await db.storage.createBucket(BUCKET, { public: false });
  if (created.error && !/exist|duplicate/i.test(created.error.message)) throw new Error('Could not prepare settings storage');
  const saved = await db.storage.from(BUCKET).upload('settings.json', JSON.stringify({ ...settings, updatedAt: new Date().toISOString(), updatedBy: user.email }), { contentType: 'application/json', upsert: true });
  if (saved.error) throw new Error('Could not save settings');
  return settings;
}
