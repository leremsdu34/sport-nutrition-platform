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

/** Facteurs exacts : 1 mile = 1 609,344 m ; 1 pied = 0,3048 m. */
export const M_PER_MILE = 1609.344;
export const M_PER_FOOT = 0.3048;

/** Distance : mètres (stockage) ↔ km ou miles (affichage). */
export function distanceToDisplay(meters: number, system: UnitSystem): number {
  return system === 'metric' ? meters / 1000 : meters / M_PER_MILE;
}
export function distanceFromDisplay(value: number, system: UnitSystem): number {
  return system === 'metric' ? value * 1000 : value * M_PER_MILE;
}

/** Dénivelé : mètres ↔ m ou pieds. */
export function elevationToDisplay(meters: number, system: UnitSystem): number {
  return system === 'metric' ? meters : meters / M_PER_FOOT;
}
export function elevationFromDisplay(value: number, system: UnitSystem): number {
  return system === 'metric' ? value : value * M_PER_FOOT;
}

/** Allure : secondes par km (moteur) → secondes par km ou par mile. */
export function paceToDisplay(secondsPerKm: number, system: UnitSystem): number {
  return system === 'metric' ? secondsPerKm : (secondsPerKm * M_PER_MILE) / 1000;
}
/** Vitesse : km/h → km/h ou mph. */
export function speedToDisplay(kmh: number, system: UnitSystem): number {
  return system === 'metric' ? kmh : (kmh * 1000) / M_PER_MILE;
}

export const TRAINING_UNIT_LABELS: Record<
  UnitSystem,
  { distance: string; elevation: string; pace: string; speed: string; load: string }
> = {
  metric: { distance: 'km', elevation: 'm', pace: '/km', speed: 'km/h', load: 'kg' },
  imperial: { distance: 'mi', elevation: 'ft', pace: '/mi', speed: 'mph', load: 'lb' },
};
