import { getUserId, json, unauth } from '@/lib/auth';
import { CONVERTER_SITES, getConverterHealth, isRemoteBrowserConfigured } from '@/lib/converters';

export const dynamic = 'force-dynamic';

const DEFAULT_PRIMARY_DOWNLOAD_API = 'https://vibe-hai-download.ai.studio';

function normalizeUrl(raw?: string): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed.replace(/\/+$/, '');
  return `https://${trimmed.replace(/\/+$/, '')}`;
}

export async function GET() {
  const uid = await getUserId();
  if (!uid) return unauth();

  const primaryBase = normalizeUrl(process.env.PRIMARY_DOWNLOAD_API_URL) || DEFAULT_PRIMARY_DOWNLOAD_API;
  const workerBase = normalizeUrl(process.env.MP3_WORKER_URL);
  const workerConfigured = !!workerBase;

  const [primary, worker] = await Promise.all([
    (async () => {
      try {
        const r = await fetch(`${primaryBase}/api/v1/status`, { signal: AbortSignal.timeout(4000) });
        if (r.ok) return await r.json().catch(() => ({ ok: true }));
        return { ok: false, status: r.status };
      } catch {
        return { ok: false, unreachable: true };
      }
    })(),
    workerBase
      ? (async () => {
          try {
            const r = await fetch(`${workerBase}/health`, { signal: AbortSignal.timeout(4000) });
            if (r.ok) return await r.json().catch(() => ({ ok: true }));
            return { ok: false, status: r.status };
          } catch {
            return { ok: false, unreachable: true };
          }
        })()
      : Promise.resolve(null),
  ]);

  return json({
    primaryConfigured: true,
    primaryUrl: primaryBase,
    primary,
    workerConfigured,
    remoteBrowserConfigured: isRemoteBrowserConfigured(),
    converterScrapersEnabled: true,
    converterSites: CONVERTER_SITES,
    converterHealth: getConverterHealth(),
    worker,
  });
}
