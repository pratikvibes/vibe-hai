/* Midnight Vinyl color tokens & scaling helpers matching app/globals.css verbatim */

export const C = {
  bg0: '#07070A',
  bg1: '#0E0E12',
  bg2: '#15151B',
  bg3: '#1D1D25',
  bg4: '#272731',
  line: '#2A2A34',
  lineStrong: '#6F6F7B',
  text: '#F2F1EC',
  text2: '#A9A9B5',
  text3: '#8A8A96',
  textOff: '#6F6F7B',
  accent: '#F4566A',
  accentInk: '#FFFFFF',
  danger: '#FF6B6B',
  warn: '#FFB020',
  ok: '#2FC2A8',
  gradStart: '#FF5A45',
  gradMid: '#E8456B',
  gradEnd: '#2FC2A8',
  panelGlass: 'rgba(14, 14, 18, 0.94)',
  scrim: 'rgba(0, 0, 0, 0.65)',
} as const;

export const GRAD_COLORS = ['#FF5A45', '#E8456B', '#2FC2A8'] as const;

export const FONT = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semi: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  black: 'Inter_800ExtraBold',
} as const;

/** Matches web `html { zoom: 0.9 }` scaling for in-app screens */
export const u = (px: number): number => Math.round(px * 0.9);

/** Unscaled 1.0 factor used for Auth screens matching auth-wall.css */
export const u1 = (px: number): number => px;

export const R = {
  panel: u(12),
  pill: 999,
  card: u(10),
  thumb: u(6),
  input: u(12),
  btn: u(10),
} as const;

export const LAYOUT = {
  topbarH: u(56),
  miniH: u(56),
  tabbarH: u(56),
  bottomStack: u(56) + u(56) + u(16),
} as const;
