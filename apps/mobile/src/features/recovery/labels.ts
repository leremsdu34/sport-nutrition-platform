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

export const fatigueScale: Record<number, string> = {
  1: 'En forme',
  2: 'Légère',
  3: 'Modérée',
  4: 'Marquée',
  5: 'Épuisé',
};
export const stressScale: Record<number, string> = {
  1: 'Détendu',
  2: 'Léger',
  3: 'Modéré',
  4: 'Élevé',
  5: 'Très élevé',
};
export const sorenessScale: Record<number, string> = {
  1: 'Aucune',
  2: 'Légères',
  3: 'Modérées',
  4: 'Fortes',
  5: 'Très fortes',
};
export const sleepQualityScale: Record<number, string> = {
  1: 'Très mauvaise',
  2: 'Mauvaise',
  3: 'Correcte',
  4: 'Bonne',
  5: 'Excellente',
};

/** Minutes → « 7 h 30 ». */
export function sleepText(min: number): string {
  const m = Math.round(min);
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

/** « 7:30 », « 7h30 », « 7 h 30 », « 7.5 » ou « 7 » (heures) → minutes ; null si invalide. */
export function parseSleep(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!t) return null;
  const hm = /^(\d{1,2})\s*(?:h|:)\s*(\d{1,2})?$/i.exec(t);
  if (hm) {
    const h = Number(hm[1]);
    const m = Number(hm[2] ?? 0);
    return m < 60 && h <= 18 ? h * 60 + m : null;
  }
  if (/^\d{1,2}(\.\d+)?$/.test(t)) {
    const h = Number(t);
    return h <= 18 ? Math.round(h * 60) : null;
  }
  return null;
}
