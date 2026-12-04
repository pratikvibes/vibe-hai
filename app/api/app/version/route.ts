import { json } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const latestVersion = (process.env.NEXT_PUBLIC_APK_VERSION || '1.0.0').trim();
  const minVersion = (process.env.NEXT_PUBLIC_APK_MIN_VERSION || latestVersion).trim();
  const apkUrl = (process.env.NEXT_PUBLIC_APK_URL || '').trim();
  const updated = (process.env.NEXT_PUBLIC_APK_UPDATED || '').trim();
  const size = (process.env.NEXT_PUBLIC_APK_SIZE || '').trim();

  return json({
    minVersion,
    latestVersion,
    apkUrl,
    updated,
    size,
  });
}
