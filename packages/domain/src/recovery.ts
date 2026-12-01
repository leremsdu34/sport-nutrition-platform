import type { SportType } from './profile';

/**
 * Charge d'entraînement et récupération (cahier § 6, Phase 0 § 11, migration 0004).
 * Les listes contrôlées par CHECK en base sont vérifiées par test (recovery.test.ts).
 */

/**
 * Méthodes de calcul de charge. Chacune produit sa propre série, dans sa propre unité :
 * elles ne s'additionnent jamais entre elles (cahier § 6).
 *  - srpe : durée (min) x RPE (CR-10), unité arbitraire (UA), tous sports ;
 *  - trimp : TRIMP de Banister à partir de la FC moyenne, si FC repos et FC max connues ;
 *  - tonnage : somme répétitions x charge des séries de travail (kg), musculation.
 */
export const LOAD_METHODS = ['srpe', 'trimp', 'tonnage'] as const;
export type LoadMethod = (typeof LOAD_METHODS)[number];

export const LOAD_METHOD_UNITS: Record<LoadMethod, string> = {
  srpe: 'UA',
  trimp: 'TRIMP',
  tonnage: 'kg',
};

/** Sensibilité des signaux d'alerte, choisie par l'utilisateur (pas de règle universelle). */
export const LOAD_SENSITIVITIES = ['conservative', 'standard', 'relaxed'] as const;
export type LoadSensitivity = (typeof LOAD_SENSITIVITIES)[number];

/** État du jour, en trois niveaux lisibles, ou inconnu faute de données. */
export const READINESS_LEVELS = ['favorable', 'watch', 'ease'] as const;
export type ReadinessLevel = (typeof READINESS_LEVELS)[number];

/** Échelles du check-in quotidien (1 à 5). */
export const CHECKIN_SCALE_MIN = 1;
export const CHECKIN_SCALE_MAX = 5;

/**
 * Check-in quotidien (déclaratif). Fatigue, stress et courbatures : 1 = rien, 5 = maximum.
 * Qualité du sommeil : 1 = très mauvaise, 5 = excellente.
 */
export interface CheckinLike {
  local_date: string;
  sleep_duration_min: number | null;
  sleep_quality: number | null;
  fatigue: number | null;
  stress: number | null;
  soreness: number | null;
  /** Provenance de la durée de sommeil : déclarée au check-in, ou mesurée par un appareil. */
  sleep_source?: 'declared' | 'measured';
  /** Ligne sans check-in : seulement la nuit mesurée par un appareil. */
  measured_only?: boolean;
}

/**
 * Mesures physiologiques du jour (données de santé) : déclarées à la main ou mesurées par un
 * appareil (Phase 10). La douleur reste une déclaration.
 */
export interface RecoveryMetricLike {
  local_date: string;
  resting_hr: number | null;
  hrv_rmssd_ms: number | null;
  pain_level: number | null;
  data_quality: 'measured' | 'estimated' | 'declared';
}

/**
 * Charge d'une séance selon une méthode (sortie du moteur sportif, entrée du moteur de
 * récupération). Une séance a au plus une ligne par méthode.
 */
export interface LoadEntry {
  activity_id: string;
  local_date: string;
  sport: SportType;
  method: LoadMethod;
  value: number;
  /** Provenance de la valeur : la sRPE est déclarée, le TRIMP estimé (formule). */
  quality: 'measured' | 'estimated' | 'declared';
}
