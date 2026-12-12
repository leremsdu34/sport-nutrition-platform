import type { ActivityGoalRow } from '@tandem/api-client';
import {
  distanceFromDisplay,
  distanceToDisplay,
  TRAINING_UNIT_LABELS,
  weightFromDisplay,
  weightToDisplay,
  type ActivityGoalMetric,
  type UnitSystem,
} from '@tandem/domain';

import { distanceText, fr, loadText } from '@/features/sport/format';

export const goalMetricLabels: Record<ActivityGoalMetric, string> = {
  race_5k: '5 km',
  race_10k: '10 km',
  race_half: 'Semi-marathon',
  race_marathon: 'Marathon',
  weekly_distance: 'Distance par semaine',
  exercise_1rm: 'Charge max (1RM estimé)',
  weekly_sessions: 'Séances par semaine',
};

/** Temps « 48:00 » ou « 1:45:00 ». */
export function clockText(totalS: number): string {
  const s = Math.round(totalS);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** « 48:00 », « 48 », « 1:45:00 » → secondes ; null si invalide. Un nombre seul = minutes. */
export function parseClock(text: string): number | null {
  const t = text.trim();
  if (/^\d+$/.test(t)) return Number(t) * 60;
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) return null;
  const [h, min, s] = [Number(m[1] ?? 0), Number(m[2]), Number(m[3])];
  if (min > 59 || s > 59) return null;
  return h * 3600 + min * 60 + s;
}

export const isRace = (m: ActivityGoalMetric) => m.startsWith('race_');

/** Valeur d'un objectif dans son unité d'affichage. */
export function goalValueText(metric: ActivityGoalMetric, v: number, u: UnitSystem): string {
  if (isRace(metric)) return clockText(v);
  if (metric === 'weekly_distance') return `${distanceText(v, u)} / sem.`;
  if (metric === 'exercise_1rm') return loadText(v, u);
  return `${fr(v, 1)} séance${v >= 2 ? 's' : ''} / sem.`;
}

/** Titre d'un objectif : « 10 km en 48:00 », « Squat : 100 kg ». */
export function goalTitle(g: ActivityGoalRow, u: UnitSystem, exerciseName?: string): string {
  if (isRace(g.metric)) return `${goalMetricLabels[g.metric]} en ${clockText(g.target_value)}`;
  if (g.metric === 'exercise_1rm')
    return `${exerciseName ?? 'Exercice'} : ${goalValueText(g.metric, g.target_value, u)}`;
  return `${goalMetricLabels[g.metric]} : ${goalValueText(g.metric, g.target_value, u)}`;
}

/** Unité de saisie d'un objectif (champ texte). */
export function goalInputUnit(metric: ActivityGoalMetric, u: UnitSystem): string {
  if (isRace(metric)) return 'temps (mm:ss ou h:mm:ss)';
  if (metric === 'weekly_distance') return `${TRAINING_UNIT_LABELS[u].distance} par semaine`;
  if (metric === 'exercise_1rm') return TRAINING_UNIT_LABELS[u].load;
  return 'séances par semaine';
}

/** Saisie → valeur stockée (s, m, kg, séances) ; null si invalide. */
export function parseGoalInput(metric: ActivityGoalMetric, text: string, u: UnitSystem) {
  if (isRace(metric)) return parseClock(text);
  const n = Number(text.trim().replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return null;
  if (metric === 'weekly_distance') return Math.round(distanceFromDisplay(n, u));
  if (metric === 'exercise_1rm') return Math.round(weightFromDisplay(n, u) * 10) / 10;
  return n;
}

/** Valeur stockée → texte du champ (pour modifier un objectif). */
export function goalInputText(metric: ActivityGoalMetric, v: number, u: UnitSystem): string {
  if (isRace(metric)) return clockText(v);
  if (metric === 'weekly_distance') return fr(distanceToDisplay(v, u), 1);
  if (metric === 'exercise_1rm') return fr(weightToDisplay(v, u), 1);
  return fr(v, 1);
}
