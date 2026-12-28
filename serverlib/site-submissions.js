import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

export const SUBMISSION_BUCKET = 'timingotech-site-submissions';
export async function recordSubmission(kind, values) {
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) throw new Error('Submission storage is not configured');
  const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const created = await db.storage.createBucket(SUBMISSION_BUCKET, { public: false });
  if (created.error && !/exist|duplicate/i.test(created.error.message)) throw new Error('Could not prepare submission storage');
  const fields = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, typeof value === 'string' ? value.slice(0, key === 'message' ? 10000 : 500) : '']));
  const record = { ...fields, id: randomUUID(), kind, status: 'new', createdAt: new Date().toISOString() };
  const saved = await db.storage.from(SUBMISSION_BUCKET).upload(`${kind}/${record.id}.json`, JSON.stringify(record), { contentType: 'application/json', upsert: false });
  if (saved.error) throw new Error('Could not save submission');
}
