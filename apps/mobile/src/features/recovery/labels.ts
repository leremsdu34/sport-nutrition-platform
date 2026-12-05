import type { LoadMethod, LoadSensitivity, ReadinessLevel } from '@tandem/domain';
import type { SignalLevel } from '@tandem/recovery-engine';

export const readinessLabels: Record<ReadinessLevel, string> = {
  favorable: 'Favorable',
  watch: 'À surveiller',
  ease: 'À ménager',
};

export const readinessHints: Record<ReadinessLevel, string> = {
  favorable: 'Tu peux suivre ton programme.',
  watch: 'Tu peux t’entraîner, en restant attentif aux signaux ci-dessous.',
  ease: 'Une séance allégée ou du repos t’aidera à récupérer.',
};

/** Pastille de niveau : couleurs des jetons (jamais de rouge d'erreur pour un état de forme). */
export const levelDotClass: Record<ReadinessLevel | SignalLevel, string> = {
  favorable: 'bg-ok',
  ok: 'bg-ok',
  info: 'bg-line',
  watch: 'bg-warn',
  ease: 'bg-recovery',
};

export const sensitivityLabels: Record<LoadSensitivity, string> = {
  conservative: 'Prudente',
  standard: 'Standard',
  relaxed: 'Souple',
};
export const sensitivityHints: Record<LoadSensitivity, string> = {
  conservative: 'Alerte plus tôt : utile en reprise, après une blessure ou une période chargée.',
  standard: 'Réglage par défaut.',
  relaxed: 'Alerte plus tard : pour un sportif habitué aux variations de charge.',
};

export const methodLabels: Record<LoadMethod, string> = {
  srpe: 'Charge sRPE',
  trimp: 'TRIMP (fréquence cardiaque)',
  tonnage: 'Tonnage',
};
export const methodHints: Record<LoadMethod, string> = {
  srpe: 'Durée (min) × effort perçu (1 à 10). Commune à tous tes sports.',
  trimp: 'Estimée à partir de ta FC moyenne, de repos et max (formule de Banister).',
  tonnage: 'Répétitions × charge des séries de travail.',
};

/** Minutes → « 7 h 30 ». */
export function sleepText(min: number): string {
  const m = Math.round(min);
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}
