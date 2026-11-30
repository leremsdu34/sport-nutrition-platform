/** Stockage en unités SI uniquement ; conversion à l'affichage (Phase 0 § 5.1). */
export const UNIT_SYSTEMS = ['metric', 'imperial'] as const;
export type UnitSystem = (typeof UNIT_SYSTEMS)[number];

export const LOCALES = ['fr-FR', 'en-GB'] as const;
export type Locale = (typeof LOCALES)[number];

export const COACH_TONES = ['tu', 'vous'] as const;
export type CoachTone = (typeof COACH_TONES)[number];

export const THEME_PREFERENCES = ['system', 'light', 'dark'] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];
