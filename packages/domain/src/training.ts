/**
 * Suivi sportif (cahier § 5, migration 0003).
 * Les énumérations PostgreSQL et les listes contrôlées par CHECK sont vérifiées par test
 * (training.test.ts).
 */
import type { SportType } from './profile';

/** Types de séance running (cahier § 5.1). */
export const RUNNING_SESSION_TYPES = [
  'easy',
  'repetitions',
  'intervals',
  'threshold',
  'long_run',
  'recovery',
  'free_run',
  'run_walk',
] as const;
export type RunningSessionType = (typeof RUNNING_SESSION_TYPES)[number];

/** Formats de séance de musculation et renforcement (cahier § 5.2). */
export const STRENGTH_FORMATS = ['traditional', 'circuit', 'hiit', 'hirt'] as const;
export type StrengthFormat = (typeof STRENGTH_FORMATS)[number];

/** Types de séance de tennis (cahier § 5.3). */
export const TENNIS_SESSION_TYPES = ['match', 'training', 'technique', 'physical'] as const;
export type TennisSessionType = (typeof TENNIS_SESSION_TYPES)[number];

export const PLANNED_SESSION_STATUSES = ['planned', 'completed', 'cancelled', 'replaced'] as const;
export type PlannedSessionStatus = (typeof PLANNED_SESSION_STATUSES)[number];

export const MUSCLE_GROUPS = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'core',
  'glutes',
  'quadriceps',
  'hamstrings',
  'calves',
  'full_body',
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const EXERCISE_EQUIPMENT = [
  'bodyweight',
  'dumbbells',
  'barbell',
  'kettlebell',
  'resistance_bands',
  'pull_up_bar',
  'bench',
  'machine',
  'cable',
  'box',
] as const;
export type ExerciseEquipment = (typeof EXERCISE_EQUIPMENT)[number];

export const EXERCISE_MEASURES = ['reps', 'time'] as const;
export type ExerciseMeasure = (typeof EXERCISE_MEASURES)[number];

/** Sports qui ont une distance (allure, vitesse, dénivelé). */
export const DISTANCE_SPORTS = [
  'running',
  'cycling',
  'swimming',
  'hiking',
] as const satisfies readonly SportType[];
export function hasDistance(sport: SportType): boolean {
  return (DISTANCE_SPORTS as readonly SportType[]).includes(sport);
}

/** Échelle d'effort perçu CR-10. */
export const RPE_MIN = 1;
export const RPE_MAX = 10;

/**
 * Séance structurée (champ planned_sessions.structure).
 * Running : étapes (échauffement, course, récupération, retour au calme) et répétitions.
 * Musculation : exercices prescrits (séries, répétitions, charge, repos, tempo).
 */
export const RUN_STEP_KINDS = ['warmup', 'run', 'recovery', 'cooldown'] as const;
export type RunStepKind = (typeof RUN_STEP_KINDS)[number];

export interface RunStep {
  kind: RunStepKind;
  duration_s?: number | undefined;
  distance_m?: number | undefined;
  /** Allure cible en secondes par km (plage facultative). */
  pace_min_s_per_km?: number | undefined;
  pace_max_s_per_km?: number | undefined;
  note?: string | undefined;
}
export interface RepeatBlock {
  kind: 'repeat';
  times: number;
  steps: RunStep[];
}
export interface ExercisePrescription {
  kind: 'exercise';
  exercise_id: string;
  sets: number;
  reps?: number | undefined;
  duration_s?: number | undefined;
  load_kg?: number | undefined;
  rest_s?: number | undefined;
  tempo?: string | undefined;
}
export type StructureItem = RunStep | RepeatBlock | ExercisePrescription;

/** Date ISO AAAA-MM-JJ → jour ISO (1 = lundi … 7 = dimanche), sans fuseau. */
export function isoWeekday(date: string): number {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Ajoute n jours à une date ISO (AAAA-MM-JJ). */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Premier jour de la semaine contenant `date` (weekStartsOn : 1 = lundi, 7 = dimanche). */
export function startOfWeek(date: string, weekStartsOn: 1 | 7 = 1): string {
  const wd = isoWeekday(date);
  const offset = weekStartsOn === 1 ? wd - 1 : wd % 7;
  return addDays(date, -offset);
}

/** Les 7 dates d'une semaine. */
export function weekDates(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Dates du mois (AAAA-MM) en grille complète de semaines. */
export function monthGrid(month: string, weekStartsOn: 1 | 7 = 1): string[] {
  const first = `${month}-01`;
  const start = startOfWeek(first, weekStartsOn);
  const next = new Date(`${first}T00:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const last = addDays(next.toISOString().slice(0, 10), -1);
  const out: string[] = [];
  for (let d = start; d <= last || out.length % 7 !== 0; d = addDays(d, 1)) out.push(d);
  return out;
}

/**
 * Occurrences d'un programme récurrent : chaque jour ISO de `weekdays` entre `from` et `to`
 * inclus. Bornée à `max` occurrences (26 semaines x 7 jours par défaut).
 */
export function expandRecurrence(
  weekdays: readonly number[],
  from: string,
  to: string,
  max = 182,
): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < max; d = addDays(d, 1)) {
    if (weekdays.includes(isoWeekday(d))) out.push(d);
  }
  return out;
}

/**
 * Durée saisie : « 45 » (minutes), « 45:30 » (min:s) ou « 1:05:30 » (h:min:s) → secondes.
 * null si le format est invalide.
 */
export function parseDuration(text: string): number | null {
  const t = text.trim();
  if (/^\d{1,4}$/.test(t)) return Number(t) * 60;
  const m = /^(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)$/.exec(t);
  if (!m) return null;
  const [, h, min, s] = m;
  if (h !== undefined && Number(min) > 59) return null;
  return Number(h ?? 0) * 3600 + Number(min) * 60 + Number(s);
}

/** Secondes → « 1:05:30 » ou « 45:30 ». */
export function formatDuration(seconds: number): string {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(r).padStart(2, '0')}`;
}

/**
 * Minutes → durée lisible en heures et minutes pour le coach : « 1 h 03 », « 2 h », « 45 min »
 * (demande de Remi du 09/12/2026 : jamais « 63 min »).
 */
export function formatHoursMinutes(minutes: number): string {
  const total = Math.round(minutes);
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** Secondes par km → « 5:12 ». */
export function formatPace(secondsPerUnit: number): string {
  const s = Math.round(secondsPerUnit);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Décalage (minutes) d'un fuseau IANA à un instant donné, via Intl. */
function tzOffsetMinutes(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instant));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return Math.round((asUtc - Math.floor(instant / 1000) * 1000) / 60000);
}

/**
 * Date et heure locales (AAAA-MM-JJ, HH:MM) dans un fuseau → instant ISO UTC.
 * À un changement d'heure, une heure inexistante est décalée vers l'avant.
 */
export function zonedTimeToUtc(date: string, time: string, timeZone: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [h, min] = time.split(':').map(Number) as [number, number];
  const wall = Date.UTC(y, m - 1, d, h, min);
  let instant = wall - tzOffsetMinutes(wall, timeZone) * 60000;
  instant = wall - tzOffsetMinutes(instant, timeZone) * 60000;
  return new Date(instant).toISOString();
}

/** Date et heure locales d'un instant dans un fuseau. */
export function utcToZoned(iso: string, timeZone: string): { date: string; time: string } {
  const t = new Date(iso).getTime();
  const local = new Date(t + tzOffsetMinutes(t, timeZone) * 60000).toISOString();
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}
