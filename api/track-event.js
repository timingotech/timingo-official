// The browser posts to this same-origin endpoint; only this fixed upstream is used.
const UPSTREAM = 'https://leadgen-1087946781393.europe-west1.run.app/track/event';
const EVENTS = new Set(['page_view', 'form_submit', 'scroll_depth', 'session_end', 'link_click']);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const hosts = new Set([req.headers.host, 'timingotech.com', 'www.timingotech.com', 'timingo.vercel.app']);
  try {
    if (req.headers.origin && !hosts.has(new URL(req.headers.origin).host)) return res.status(403).json({ error: 'Origin not allowed' });
    if (req.headers['sec-fetch-site'] === 'cross-site') return res.status(403).json({ error: 'Origin not allowed' });
  } catch { return res.status(403).json({ error: 'Origin not allowed' }); }

  let input = req.body;
  if (typeof input === 'string') {
    try { input = JSON.parse(input); } catch { return res.status(400).json({ error: 'Invalid event' }); }
  }
  if (!input || Array.isArray(input) || typeof input !== 'object') return res.status(400).json({ error: 'Invalid event' });
  if (Buffer.byteLength(JSON.stringify(input)) > 8192) return res.status(413).json({ error: 'Event too large' });
  if (!EVENTS.has(input.event_type) || typeof input.url !== 'string') return res.status(400).json({ error: 'Invalid event' });
  try {
    const url = new URL(input.url);
    if (url.protocol !== 'https:' || !hosts.has(url.host)) throw new Error();
  } catch { return res.status(400).json({ error: 'Invalid page URL' }); }
  const text = (value, max = 254) => typeof value === 'string' ? value.slice(0, max) : null;
  const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max ? value : null;
  const metadata = {};
  for (const key of ['action', 'method', 'path', 'title']) {
    const value = text(input.metadata?.[key], 1000);
    if (value !== null) metadata[key] = value;
  }
  const payload = {
    event_type: input.event_type, url: input.url.slice(0, 2048),
    target_url: text(input.target_url, 2048), event_name: text(input.event_name),
    user_email: text(input.user_email), lead_id: integer(input.lead_id, 1, Number.MAX_SAFE_INTEGER),
    session_id: text(input.session_id), dwell_seconds: integer(input.dwell_seconds, 0, 604800),
    scroll_depth: integer(input.scroll_depth, 0, 100), metadata,
    campaign_source: text(input.campaign_source) || '', campaign_medium: text(input.campaign_medium) || '',
    campaign_name: text(input.campaign_name) || ''
  };
  try {
    const upstream = await fetch(UPSTREAM, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(5000), redirect: 'error'
    });
    if (!upstream.ok) return res.status(502).json({ error: 'Tracking service unavailable' });
    return res.status(200).json({ ok: true });
  } catch { return res.status(502).json({ error: 'Tracking service unavailable' }); }
}
