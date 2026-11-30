import type { DataQuality, LoadEntry, LoadMethod, SportType } from '@tandem/domain';
import { roundTo } from '@tandem/shared';
import { sessionVolume, type SetLike } from './strength';

/**
 * Charge d'entraînement par séance (cahier § 6), algorithme training.session_load 1.0.0.
 *
 *  - session-RPE (Foster, 2001) : durée (min) x RPE CR-10. Méthode commune à tous les sports,
 *    la seule dont les séances s'additionnent entre sports. Sans RPE, la séance n'a pas de
 *    sRPE : aucune valeur n'est inventée, elle est signalée « à compléter ».
 *  - TRIMP de Banister (1991) : durée (min) x ΔFC x a x e^(b x ΔFC), ΔFC = (FC moy - FC repos)
 *    / (FC max - FC repos) ; a = 0,64, b = 1,92 (hommes), a = 0,86, b = 1,67 (femmes), moyenne
 *    des deux sans sexe renseigné. Toujours une estimation (formule de population).
 *  - Tonnage : volume des séries de travail en kg (musculation).
 *
 * Les méthodes ne sont jamais additionnées entre elles : chaque séance produit au plus une
 * ligne par méthode, et le moteur de récupération traite chaque méthode séparément.
 */
export interface LoadActivityLike {
  id: string;
  sport: SportType;
  local_date: string;
  duration_s: number;
  rpe: number | null;
}

export interface LoadContext {
  /** FC moyenne de la séance (donnée de santé, avec consentement). */
  avgHr?: number | null | undefined;
  /** FC de repos de référence (médiane récente) et FC max (mesurée ou estimée). */
  restingHr?: number | null | undefined;
  maxHr?: number | null | undefined;
  biologicalSex?: 'female' | 'male' | null | undefined;
  /** Séries de musculation de la séance. */
  sets?: readonly SetLike[] | undefined;
}

const BANISTER = {
  male: { a: 0.64, b: 1.92 },
  female: { a: 0.86, b: 1.67 },
} as const;

/** sRPE d'une séance ; null sans RPE. */
export function sessionRpeLoad(durationS: number, rpe: number | null): number | null {
  if (rpe == null) return null;
  if (!Number.isFinite(durationS) || durationS <= 0) throw new RangeError('durée invalide');
  if (!Number.isInteger(rpe) || rpe < 1 || rpe > 10) throw new RangeError('RPE hors 1-10');
  return roundTo((durationS / 60) * rpe, 1);
}

/** TRIMP de Banister ; null si une des fréquences cardiaques manque ou est incohérente. */
export function banisterTrimp(
  durationS: number,
  avgHr: number | null | undefined,
  restingHr: number | null | undefined,
  maxHr: number | null | undefined,
  sex: 'female' | 'male' | null | undefined,
): number | null {
  if (avgHr == null || restingHr == null || maxHr == null) return null;
  if (maxHr - restingHr < 20 || durationS <= 0) return null;
  const ratio = Math.min(1, Math.max(0, (avgHr - restingHr) / (maxHr - restingHr)));
  const k = (c: { a: number; b: number }) => c.a * Math.exp(c.b * ratio);
  const factor = sex ? k(BANISTER[sex]) : (k(BANISTER.male) + k(BANISTER.female)) / 2;
  return roundTo((durationS / 60) * ratio * factor, 1);
}

/** Toutes les charges calculables d'une séance, une ligne par méthode. */
export function sessionLoads(a: LoadActivityLike, ctx: LoadContext = {}): LoadEntry[] {
  const base = { activity_id: a.id, local_date: a.local_date, sport: a.sport };
  const out: LoadEntry[] = [];
  const srpe = sessionRpeLoad(a.duration_s, a.rpe);
  if (srpe != null) out.push({ ...base, method: 'srpe', value: srpe, quality: 'declared' });
  const trimp = banisterTrimp(a.duration_s, ctx.avgHr, ctx.restingHr, ctx.maxHr, ctx.biologicalSex);
  if (trimp != null) out.push({ ...base, method: 'trimp', value: trimp, quality: 'estimated' });
  if (a.sport === 'strength_training' && ctx.sets && ctx.sets.length > 0) {
    out.push({
      ...base,
      method: 'tonnage',
      value: roundTo(sessionVolume(ctx.sets), 1),
      quality: 'declared',
    });
  }
  return out;
}

/** Séances sans RPE : leur sRPE manque, l'utilisateur est invité à la compléter. */
export function sessionsMissingRpe<T extends LoadActivityLike>(activities: readonly T[]): T[] {
  return activities.filter((a) => a.rpe == null);
}

export interface LoadTotals {
  method: LoadMethod;
  total: number;
  sessions: number;
  quality: DataQuality | 'mixed';
}

/**
 * Totaux par méthode sur un ensemble de lignes de charge : jamais de total toutes méthodes
 * confondues.
 */
export function totalsByMethod(entries: readonly LoadEntry[]): LoadTotals[] {
  const map = new Map<LoadMethod, LoadTotals>();
  for (const e of entries) {
    const t = map.get(e.method) ?? { method: e.method, total: 0, sessions: 0, quality: e.quality };
    t.total = roundTo(t.total + e.value, 1);
    t.sessions += 1;
    if (t.quality !== e.quality) t.quality = 'mixed';
    map.set(e.method, t);
  }
  return [...map.values()];
}
