import { getUserId, json, unauth } from '@/lib/auth';
import { CONVERTER_SITES, getConverterHealth } from '@/lib/converters';
import { getActiveRapidProviders, getRapidHealth, isRapidApiConfigured } from '@/lib/rapidapi';

export const dynamic = 'force-dynamic';

function normalizeWorkerUrl(raw?: string): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export async function GET() {
  const uid = await getUserId();
  if (!uid) return unauth();

  const base = normalizeWorkerUrl(process.env.MP3_WORKER_URL);
  const workerConfigured = !!base;
  let worker: any = null;

  if (base) {
    try {
      const u = new URL('/health', base.endsWith('/') ? base : `${base}/`);
      const r = await fetch(u.toString(), { signal: AbortSignal.timeout(4000) });
      if (r.ok) {
        worker = await r.json().catch(() => null);
      } else {
        worker = { ok: false, status: r.status };
      }
    } catch {
      worker = { ok: false, unreachable: true };
    }
  }

  return json({
    workerConfigured,
    converterScrapersEnabled: process.env.CONVERTER_SCRAPERS !== '0',
    converterSites: CONVERTER_SITES,
    converterHealth: getConverterHealth(),
    rapidApiConfigured: isRapidApiConfigured(),
    rapidApiProviders: getActiveRapidProviders(),
    rapidApiHealth: getRapidHealth(),
    worker,
  });
}
