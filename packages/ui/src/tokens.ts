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
  /** Bleu ciel, accent d'action de l'interface (refonte visuelle du 09/12/2026, choix de Remi). */
  ciel: { light: '#1C8FE3', dark: '#5CC2FF' },
} as const;

/** Couleurs sémantiques. Volontairement pas de « danger » nutritionnel. */
export const semantic = {
  bg: { light: '#F3F6FA', dark: '#0B0F14' },
  surface: { light: '#FFFFFF', dark: '#141A22' },
  'surface-2': { light: '#F1F4F8', dark: '#1C232D' },
  ink: { light: '#14171C', dark: '#EEF2F7' },
  'ink-2': { light: '#5D6675', dark: '#9AA4B2' },
  line: { light: '#E6EBF1', dark: '#26303C' },
  sport: brand.piste,
  nutrition: brand.potager,
  recovery: brand.lavande,
  /** Balle : fond uniquement, jamais du texte sur fond clair. */
  accent: brand.balle,
  /** Texte posé sur la Balle : encre foncée dans les deux schémas. */
  'on-accent': { light: '#0E1116', dark: '#0E1116' },
  /** Accent d'action : saisie rapide, Coach, onglet actif (fond ou texte gras). */
  energy: brand.ciel,
  /** Texte et pictogrammes posés sur l'accent d'action. */
  'on-energy': { light: '#FFFFFF', dark: '#0B0F14' },
  ok: { light: '#1E7B34', dark: '#4CC26A' },
  warn: { light: '#9A6400', dark: '#E0A93A' },
  /** Voile derrière une feuille modale (utilisé avec opacité). */
  scrim: { light: '#0E1116', dark: '#000000' },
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

/**
 * Émoticône d'un repas selon l'écart à son objectif (choix de Remi du 05/12/2026 : vert, jaune,
 * orange, rouge). Réservé à cet indicateur : jamais sur un texte ni sur une jauge.
 */
export const mealScore = {
  green: { light: '#2E9E4A', dark: '#4CC26A' },
  yellow: { light: '#E8C21C', dark: '#F2D23C' },
  orange: { light: '#EE7A12', dark: '#F28F35' },
  red: { light: '#D93B2B', dark: '#EF6A5C' },
} as const;

export const spacing = [4, 8, 12, 16, 20, 24, 32, 40, 56] as const;
export const layout = {
  screenMarginMobile: 16,
  screenMarginWide: 28,
  cardGap: 12,
  maxContentWidth: 1240,
  minTouchTarget: 44,
} as const;

export const radii = { badge: 8, control: 12, card: 22, sheet: 28, pill: 999 } as const;

/** Points de rupture sur la largeur de la zone de contenu. */
export const breakpoints = { twoColumns: 560, sidebar: 720, threeColumns: 860 } as const;

/**
 * Échelle typographique (planche du design system). Affichage, titres et grands chiffres
 * utilisent Archivo étendu (axe wdth à 118), le reste Archivo normal.
 */
export const typography = {
  display: { size: 40, lineHeight: 1.05, weight: '800' },
  /** Grand chiffre d'une carte (kcal restantes, poids moyen…). */
  figure: { size: 34, lineHeight: 1, weight: '800' },
  title: { size: 26, lineHeight: 1.15, weight: '800' },
  /** Titre d'écran dans la barre du haut à partir de 720 px. */
  'title-wide': { size: 30, lineHeight: 1.1, weight: '800' },
  /** Titre d'une carte (« Séance prévue »). */
  'card-title': { size: 16, lineHeight: 1.3, weight: '800' },
  heading: { size: 16, lineHeight: 1.3, weight: '700' },
  body: { size: 16, lineHeight: 1.5, weight: '400' },
  caption: { size: 13, lineHeight: 1.4, weight: '500' },
  label: { size: 11.5, lineHeight: 1.2, weight: '600' },
} as const;

/**
 * Dégradés (direction « Immersif » choisie par Remi le 09/12/2026) : en-tête des écrans
 * Accueil et Nutrition, pastilles des cartes de synthèse. Du clair (haut gauche) au foncé.
 */
export const gradients = {
  hero: { light: ['#7FD3FF', '#2BA3F0', '#1466C8'], dark: ['#1F6FAF', '#14508A', '#0B2E55'] },
  sky: { light: ['#7FD3FF', '#1C8FE3'], dark: ['#5CC2FF', '#1C6FB8'] },
  recovery: { light: ['#B8A8FA', '#6A4CE2'], dark: ['#B8A8FA', '#6A4CE2'] },
  nutrition: { light: ['#6FDCB8', '#0D7A5F'], dark: ['#6FDCB8', '#0D7A5F'] },
} as const;
export type GradientName = keyof typeof gradients;

export const motion = { state: 150, sheet: 250 } as const;

/** Ombres (style boxShadow, iOS, Android et web). Neutres : aucune couleur de marque. */
export const shadows = {
  card: '0px 8px 24px rgba(20, 60, 110, 0.08)',
  floating: '0px 10px 30px rgba(20, 60, 110, 0.18)',
} as const;

/**
 * Familles chargées par @expo-google-fonts/archivo, plus Archivo étendu (instance statique
 * wdth 118 / wght 800 de la police variable, OFL, dans apps/mobile/assets/fonts).
 */
export const fonts = {
  display: 'ArchivoExpanded_800ExtraBold',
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
  for (const [name, value] of Object.entries(mealScore))
    out[`--color-score-${name}`] = hexToRgb(value[scheme]);
  return out;
}
