/**
 * Jetons du design system Tandem (spec Phase 1, validée le 30/11/2026).
 * SEULE source de vérité : le preset NativeWind, les graphiques et le web les importent.
 * Aucun composant n'écrit une couleur en dur.
 */
export const brand = {
  encre: { light: '#0E1116', dark: '#ECEEF2' },
  piste: { light: '#2440D6', dark: '#7B90FF' },
  potager: { light: '#0D7A5F', dark: '#3CC79D' },
  lavande: { light: '#6A4CE2', dark: '#A897F5' },
  balle: { light: '#D4F23A', dark: '#D4F23A' },
} as const;

/** Couleurs sémantiques. Volontairement pas de « danger » nutritionnel. */
export const semantic = {
  bg: { light: '#F4F5F2', dark: '#0B0D12' },
  surface: { light: '#FFFFFF', dark: '#151922' },
  'surface-2': { light: '#EEF0EC', dark: '#1D222D' },
  ink: { light: '#0E1116', dark: '#ECEEF2' },
  'ink-2': { light: '#4A515C', dark: '#A3AAB6' },
  line: { light: '#E2E5E0', dark: '#2A303C' },
  sport: brand.piste,
  nutrition: brand.potager,
  recovery: brand.lavande,
  /** Balle : fond uniquement, jamais du texte sur fond clair. */
  accent: brand.balle,
  ok: { light: '#1E7B34', dark: '#4CC26A' },
  warn: { light: '#9A6400', dark: '#E0A93A' },
  /** Réservé aux erreurs système et actions destructrices. */
  error: { light: '#B3261E', dark: '#F2B8B5' },
} as const;
export type SemanticColor = keyof typeof semantic;

/** Couleurs de macros, ordre fixe (validées daltonisme et contraste). */
export const macros = {
  protein: { light: '#C2408F', dark: '#E24D8B' },
  carbs: { light: '#E58A00', dark: '#C98200' },
  fat: { light: '#3D5AFE', dark: '#5C7CFF' },
  fiber: { light: '#008A17', dark: '#0AAC23' },
} as const;

export const spacing = [4, 8, 12, 16, 20, 24, 32, 40, 56] as const;
export const layout = {
  screenMarginMobile: 16,
  screenMarginWide: 28,
  cardGap: 12,
  maxContentWidth: 1240,
  minTouchTarget: 44,
} as const;

export const radii = { badge: 8, control: 12, card: 16, sheet: 24, pill: 999 } as const;

/** Points de rupture sur la largeur de la zone de contenu. */
export const breakpoints = { twoColumns: 560, sidebar: 720, threeColumns: 860 } as const;

export const typography = {
  display: { size: 36, lineHeight: 1.05, weight: '800' },
  title: { size: 24, lineHeight: 1.1, weight: '800' },
  heading: { size: 16, lineHeight: 1.3, weight: '700' },
  body: { size: 16, lineHeight: 1.5, weight: '400' },
  caption: { size: 13, lineHeight: 1.4, weight: '500' },
  label: { size: 11.5, lineHeight: 1.2, weight: '600' },
} as const;

export const motion = { state: 150, sheet: 250 } as const;

/** Familles chargées par @expo-google-fonts/archivo (web : Google Fonts). */
export const fonts = {
  regular: 'Archivo_400Regular',
  medium: 'Archivo_500Medium',
  semibold: 'Archivo_600SemiBold',
  bold: 'Archivo_700Bold',
  extrabold: 'Archivo_800ExtraBold',
} as const;

export type ColorScheme = 'light' | 'dark';

const hexToRgb = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
};

/** Variables CSS (canaux RGB) pour un schéma de couleurs, consommées par le preset NativeWind. */
export function colorVariables(scheme: ColorScheme): Record<`--color-${string}`, string> {
  const out: Record<`--color-${string}`, string> = {};
  for (const [name, value] of Object.entries(semantic))
    out[`--color-${name}`] = hexToRgb(value[scheme]);
  for (const [name, value] of Object.entries(macros))
    out[`--color-macro-${name}`] = hexToRgb(value[scheme]);
  return out;
}
