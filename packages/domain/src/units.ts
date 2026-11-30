/** Stockage en unités SI uniquement ; conversion à l'affichage (Phase 0 § 5.1). */
export const UNIT_SYSTEMS = ['metric', 'imperial'] as const;
export type UnitSystem = (typeof UNIT_SYSTEMS)[number];

export const LOCALES = ['fr-FR', 'en-GB'] as const;
export type Locale = (typeof LOCALES)[number];

export const COACH_TONES = ['tu', 'vous'] as const;
export type CoachTone = (typeof COACH_TONES)[number];

export const THEME_PREFERENCES = ['system', 'light', 'dark'] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];

/** Facteurs exacts (définitions internationales de 1959). */
export const KG_PER_LB = 0.45359237;
export const M_PER_INCH = 0.0254;

/** Taille : mètres (stockage) ↔ unité d'affichage (cm ou pouces). */
export function heightToDisplay(heightM: number, system: UnitSystem): number {
  return system === 'metric' ? heightM * 100 : heightM / M_PER_INCH;
}
export function heightFromDisplay(value: number, system: UnitSystem): number {
  return system === 'metric' ? value / 100 : value * M_PER_INCH;
}

/** Poids : kilogrammes (stockage) ↔ unité d'affichage (kg ou livres). */
export function weightToDisplay(weightKg: number, system: UnitSystem): number {
  return system === 'metric' ? weightKg : weightKg / KG_PER_LB;
}
export function weightFromDisplay(value: number, system: UnitSystem): number {
  return system === 'metric' ? value : value * KG_PER_LB;
}

export const UNIT_LABELS: Record<UnitSystem, { height: string; weight: string }> = {
  metric: { height: 'cm', weight: 'kg' },
  imperial: { height: 'in', weight: 'lb' },
};
