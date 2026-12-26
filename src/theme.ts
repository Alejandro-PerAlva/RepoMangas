import type { TextStyle } from 'react-native';

export const C = {
  // Superficies obsidiana limpias
  bg: '#09090B',
  card: '#131318',
  card2: '#1C1C24',
  border: 'rgba(255, 255, 255, 0.08)',
  borderStrong: 'rgba(255, 255, 255, 0.16)',

  // Neutros de texto (WCAG AA)
  text: '#FAFAFA',
  dim: '#A1A1AA',
  muted: '#71717A',

  // Color contenido y semántico
  accent: '#8B5CF6',
  accentSoft: 'rgba(139, 92, 246, 0.16)',
  accentBorder: 'rgba(139, 92, 246, 0.48)',
  amber: '#F59E0B',
  amberSoft: 'rgba(245, 158, 11, 0.15)',
  green: '#22C55E',
  greenSoft: 'rgba(34, 197, 94, 0.15)',
  red: '#EF4444',
  redSoft: 'rgba(239, 68, 68, 0.15)',

  // Contraste y overlays
  onAccent: '#FFFFFF',
  onBright: '#09090B',
  backdrop: 'rgba(0, 0, 0, 0.76)',
  badgeBg: 'rgba(9, 9, 11, 0.84)',
  heroScrimTop: 'rgba(9, 9, 11, 0.48)',
  heroScrimMid: 'rgba(9, 9, 11, 0.82)',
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
  sheet: 22,
  pill: 999,
} as const;

export const T = {
  display: { fontSize: 24, fontWeight: '800', lineHeight: 30, letterSpacing: -0.4 },
  title: { fontSize: 19, fontWeight: '800', lineHeight: 25, letterSpacing: -0.2 },
  section: { fontSize: 16, fontWeight: '700', lineHeight: 22, letterSpacing: -0.1 },
  card: { fontSize: 15, fontWeight: '700', lineHeight: 20 },
  body: { fontSize: 14, fontWeight: '400', lineHeight: 20 },
  label: { fontSize: 13, fontWeight: '600', lineHeight: 18 },
  caption: { fontSize: 12, fontWeight: '400', lineHeight: 16 },
  micro: { fontSize: 11, fontWeight: '600', lineHeight: 15 },
  badge: { fontSize: 10, fontWeight: '800', lineHeight: 13 },
} as const satisfies Record<string, TextStyle>;
