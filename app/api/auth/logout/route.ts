import { endSession, json } from '@/lib/auth';
export async function POST() { endSession(); return json({ ok: true }); }
