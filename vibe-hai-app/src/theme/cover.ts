/* Port of lib/cover.ts so playlist covers and avatars match web identically */

const PAL: [string, string][] = [
  ['#FF5A45', '#E8456B'], ['#2FC2A8', '#2B6CB0'], ['#8B5CF6', '#EC4899'], ['#F59E0B', '#EF4444'], ['#06B6D4', '#6366F1'],
  ['#22C55E', '#0EA5E9'], ['#F472B6', '#FB923C'], ['#A855F7', '#3B82F6'], ['#14B8A6', '#84CC16'], ['#EF4444', '#7C3AED'],
  ['#EAB308', '#F97316'], ['#0EA5E9', '#10B981'], ['#EC4899', '#6366F1'], ['#F43F5E', '#FBBF24'], ['#38BDF8', '#A78BFA'],
];

function hash(s: string): number {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) {
    x = Math.imul(x ^ s.charCodeAt(i), 16777619);
  }
  return x >>> 0;
}

export function gradientColorsFor(seed: string | number): {
  colors: [string, string, string];
  start: { x: number; y: number };
  end: { x: number; y: number };
  tintRgb: string;
} {
  const n = hash(String(seed));
  const [a, b] = PAL[n % PAL.length];
  const c = PAL[(n >>> 5) % PAL.length][1];
  const ang = ((n >>> 9) % 360) * (Math.PI / 180);
  const dx = Math.cos(ang) * 0.5;
  const dy = Math.sin(ang) * 0.5;
  const tintRgb = `${parseInt(a.slice(1, 3), 16)},${parseInt(a.slice(3, 5), 16)},${parseInt(a.slice(5, 7), 16)}`;
  return {
    colors: [a, b, c],
    start: { x: 0.5 - dx, y: 0.5 - dy },
    end: { x: 0.5 + dx, y: 0.5 + dy },
    tintRgb,
  };
}

export function coverUrl(p: any): string | null {
  if (!p) return null;
  return p.cover || null;
}

export function coverInitial(p: any): string {
  return ((p?.name || '').trim()[0] || '\u266A').toUpperCase();
}
