import type { TextStyle } from 'react-native';

export const C = {
  // Superficies
  bg: '#0B0B0F',
  card: '#14141B',
  card2: '#1E1E28',
  border: '#272736',
  borderStrong: '#36364A',

  // Texto (contraste WCAG AA sobre bg y card)
  text: '#F4F4F8',
  dim: '#9E9EB3',
  muted: '#78788E',

  // Acentos y estados semánticos
  accent: '#7C5CFF',
  accentSoft: 'rgba(124, 92, 255, 0.16)',
  accentBorder: 'rgba(124, 92, 255, 0.45)',
  amber: '#FFB020',
  amberSoft: 'rgba(255, 176, 32, 0.15)',
  green: '#3DDC84',
  greenSoft: 'rgba(61, 220, 132, 0.15)',
  red: '#FF5C6C',
  redSoft: 'rgba(255, 92, 108, 0.15)',

  // Contraste y overlays
  onAccent: '#FFFFFF',
  onBright: '#111116',
  backdrop: 'rgba(0, 0, 0, 0.72)',
  badgeBg: 'rgba(11, 11, 15, 0.82)',
} as const;

export const S = {
  xxs: 4,
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

export const R = {
  xs: 6,
  sm: 8,
  md: 10,
  lg: 12,
  xl: 16,
  sheet: 20,
  pill: 999,
} as const;

export const T = {
  display: { fontSize: 22, fontWeight: '800', lineHeight: 28 },
  title: { fontSize: 18, fontWeight: '800', lineHeight: 24 },
  section: { fontSize: 16, fontWeight: '800', lineHeight: 22 },
  card: { fontSize: 15, fontWeight: '700', lineHeight: 20 },
  body: { fontSize: 14, fontWeight: '400', lineHeight: 20 },
  label: { fontSize: 13, fontWeight: '600', lineHeight: 18 },
  caption: { fontSize: 12, fontWeight: '400', lineHeight: 16 },
  micro: { fontSize: 11, fontWeight: '600', lineHeight: 15 },
  badge: { fontSize: 10, fontWeight: '800', lineHeight: 13 },
} as const satisfies Record<string, TextStyle>;
