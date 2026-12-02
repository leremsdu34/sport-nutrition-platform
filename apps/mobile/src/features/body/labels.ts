import type { BodyField, BodyFatMethod, RateStatus } from '@tandem/body-composition-engine';
import { M_PER_INCH, weightToDisplay, type UnitSystem } from '@tandem/domain';

import { fr } from '@/features/sport/format';

export const bodyFatMethodLabels: Record<BodyFatMethod, string> = {
  smart_scale: 'Balance connectée',
  skinfold: 'Plis cutanés',
  dexa: 'DEXA',
  tape: 'Mètre ruban',
  other: 'Autre',
};

export const fieldLabels: Record<BodyField, string> = {
  body_fat_pct: 'Masse grasse',
  muscle_mass_kg: 'Masse musculaire',
  waist_cm: 'Tour de taille',
  hip_cm: 'Tour de hanches',
  chest_cm: 'Tour de poitrine',
  arm_cm: 'Tour de bras',
  thigh_cm: 'Tour de cuisse',
};

export const rateStatusLabels: Record<RateStatus, string> = {
  on_track: 'Dans le rythme visé',
  too_fast: 'Plus rapide que conseillé',
  too_slow: 'Plus lent que visé',
  opposite: 'Dans le sens opposé',
  drifting: 'Le poids s’éloigne de la stabilité',
};

export const goalLabels = {
  fat_loss: 'perte de gras',
  muscle_gain: 'prise de muscle',
  recomposition: 'recomposition',
  maintenance: 'maintien',
} as const;

export const weightUnit = (u: UnitSystem) => (u === 'metric' ? 'kg' : 'lb');
export const lengthUnit = (u: UnitSystem) => (u === 'metric' ? 'cm' : 'in');

export const weightText = (kg: number, u: UnitSystem, decimals = 1) =>
  `${fr(weightToDisplay(kg, u), decimals)} ${weightUnit(u)}`;

/** Différence signée : « +0,4 kg », « −1,2 kg ». */
export const signed = (n: number, text: (abs: number) => string) =>
  `${n > 0 ? '+' : n < 0 ? '−' : '±'}${text(Math.abs(n))}`;

export const cmToDisplay = (cm: number, u: UnitSystem) =>
  u === 'metric' ? cm : cm / (M_PER_INCH * 100);
export const cmFromDisplay = (v: number, u: UnitSystem) =>
  u === 'metric' ? v : v * M_PER_INCH * 100;
export const lengthText = (cm: number, u: UnitSystem) =>
  `${fr(cmToDisplay(cm, u), 1)} ${lengthUnit(u)}`;

/** Valeur d'un indicateur dans l'unité de l'utilisateur. */
export function fieldText(f: BodyField, v: number, u: UnitSystem): string {
  if (f === 'body_fat_pct') return `${fr(v, 1)} %`;
  if (f === 'muscle_mass_kg') return weightText(v, u);
  return lengthText(v, u);
}
