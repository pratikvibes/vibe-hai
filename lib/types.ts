export type T = { id: string; title: string; artist: string; thumb: string; duration: number; row?: number };

export async function api(url: string, method = 'GET', body?: any) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 401 && !url.startsWith('/api/auth/')) { window.location.reload(); return { error: 'Please log in' } as any; }
  return r.json();
}

export const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
