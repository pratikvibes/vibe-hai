/* One place decides what a playlist picture looks like, so the sidebar, the library, the profile and the playlist header can never disagree.
   Uploaded cover, otherwise a generated gradient that is unique and stable per playlist (never the first song, which changes). */
const PAL = [
  ['#FF5A45', '#E8456B'], ['#2FC2A8', '#2B6CB0'], ['#8B5CF6', '#EC4899'], ['#F59E0B', '#EF4444'], ['#06B6D4', '#6366F1'],
  ['#22C55E', '#0EA5E9'], ['#F472B6', '#FB923C'], ['#A855F7', '#3B82F6'], ['#14B8A6', '#84CC16'], ['#EF4444', '#7C3AED'],
  ['#EAB308', '#F97316'], ['#0EA5E9', '#10B981'], ['#EC4899', '#6366F1'], ['#F43F5E', '#FBBF24'], ['#38BDF8', '#A78BFA'],
];
function hash(s: string) { let x = 2166136261; for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619); return x >>> 0; }

export function gradientFor(seed: string | number) {
  const n = hash(String(seed)), [a, b] = PAL[n % PAL.length], c = PAL[(n >>> 5) % PAL.length][1];
  const ang = (n >>> 9) % 360, gx = 15 + ((n >>> 13) % 60), gy = 10 + ((n >>> 17) % 50);
  return `radial-gradient(circle at ${gx}% ${gy}%,rgba(255,255,255,.30),transparent 55%),radial-gradient(circle at ${100 - gx}% 100%,${c}99,transparent 60%),linear-gradient(${ang}deg,${a},${b})`;
}

export const gradientRgb = (seed: string | number) => { const h = PAL[hash(String(seed)) % PAL.length][0]; return `${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)}`; };

export function coverUrl(p: any): string | null {
  if (!p) return null;
  return p.cover || null;
}
export function coverStyle(p: any): React.CSSProperties {
  const u = coverUrl(p);
  return u ? { backgroundImage: `url("${u}")` } : { backgroundImage: gradientFor(p?.id ?? p?.name ?? 'vibe') };
}
export const coverInitial = (p: any) => ((p?.name || '').trim()[0] || '\u266A').toUpperCase();
