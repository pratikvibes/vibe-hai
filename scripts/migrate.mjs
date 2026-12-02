import { neon } from '@neondatabase/serverless';
import { readFileSync } from 'node:fs';
import 'dotenv/config';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
const sql = neon(process.env.DATABASE_URL);
const stmts = readFileSync('schema.sql', 'utf8').split(';').map((s) => s.trim()).filter(Boolean);
for (const s of stmts) await sql(s);
console.log('Vibe Hai: database ready (' + stmts.length + ' statements)');
