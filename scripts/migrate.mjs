// Runs before every build (see "build" in package.json), so a fresh Neon database
// gets its tables on the first deploy. Every statement in schema.sql is idempotent.
import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';

try {
  const { config } = await import('dotenv'); // local only; Vercel injects env vars itself
  config({ path: '.env.local' });
  config();
} catch {}

const url = process.env.DATABASE_URL;
if (!url) {
  if (process.env.VERCEL) {
    console.error('Vibe Hai: DATABASE_URL is missing. Add it in Vercel > Settings > Environment Variables, then redeploy.');
    process.exit(1);
  }
  console.warn('Vibe Hai: DATABASE_URL is not set, skipping database setup.');
  process.exit(0);
}

const sql = neon(url);
const run = (q) => (typeof sql.query === 'function' ? sql.query(q) : sql(q));
const stmts = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8')
  .replace(/^\s*--.*$/gm, '')
  .split(';')
  .map((s) => s.trim())
  .filter(Boolean);

const maxAttempts = process.env.VERCEL ? 3 : 1;
for (let attempt = 1; attempt <= maxAttempts; attempt++) {
  try {
    for (const s of stmts) await run(s);
    console.log(`Vibe Hai: database ready (${stmts.length} statements)`);
    process.exit(0);
  } catch (e) {
    console.error(`Vibe Hai: database setup failed (attempt ${attempt}/${maxAttempts}): ${e.message}`);
    if (attempt === maxAttempts) {
      if (process.env.VERCEL) process.exit(1);
      console.warn('Vibe Hai: continuing build without remote database connection.');
      process.exit(0);
    }
    await new Promise((r) => setTimeout(r, 2500)); // Neon may be waking from idle
  }
}
