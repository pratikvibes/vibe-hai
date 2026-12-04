import { getUserId, json, unauth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const uid = await getUserId();
  if (!uid) return unauth();
  return json({
    workerConfigured: !!process.env.MP3_WORKER_URL?.trim(),
  });
}
