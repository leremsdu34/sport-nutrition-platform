import type {
  DataQuality,
  ExerciseEquipment,
  MuscleGroup,
  PlannedSessionStatus,
  RunStepKind,
  RunningSessionType,
  StrengthFormat,
  TennisSessionType,
} from '@tandem/domain';
import type { RunningRecordKey } from '@tandem/training-engine';

export { bodyAreaLabels, dayLabels, levelLabels, sportLabels } from '@/features/profile/labels';

export const qualityLabels: Record<DataQuality, string> = {
  measured: 'Mesurée (capteur)',
  estimated: 'Estimée (montre, appli)',
  declared: 'Mon estimation',
};

export const runningTypeLabels: Record<RunningSessionType, string> = {
  easy: 'Endurance fondamentale',
  repetitions: 'Fractionné',
  intervals: 'Intervalles',
  threshold: 'Seuil',
  long_run: 'Sortie longue',
  recovery: 'Récupération',
  free_run: 'Course libre',
  run_walk: 'Marche-course',
};

export const strengthFormatLabels: Record<StrengthFormat, string> = {
  traditional: 'Musculation traditionnelle',
  circuit: 'Circuit',
  hiit: 'HIIT',
  hirt: 'HIRT',
};

export const tennisTypeLabels: Record<TennisSessionType, string> = {
  match: 'Match',
  training: 'Entraînement',
  technique: 'Travail technique',
  physical: 'Travail physique',
};

export const statusLabels: Record<PlannedSessionStatus, string> = {
  planned: 'Prévue',
  completed: 'Réalisée',
  cancelled: 'Annulée',
  replaced: 'Remplacée',
};

export const muscleLabels: Record<MuscleGroup, string> = {
  chest: 'Pectoraux',
  back: 'Dos',
  shoulders: 'Épaules',
  biceps: 'Biceps',
  triceps: 'Triceps',
  core: 'Abdos, gainage',
  glutes: 'Fessiers',
  quadriceps: 'Quadriceps',
  hamstrings: 'Ischio-jambiers',
  calves: 'Mollets',
  full_body: 'Corps entier',
};

export const exerciseEquipmentLabels: Record<ExerciseEquipment, string> = {
  bodyweight: 'Poids du corps',
  dumbbells: 'Haltères',
  barbell: 'Barre',
  kettlebell: 'Kettlebell',
  resistance_bands: 'Élastiques',
  pull_up_bar: 'Barre de traction',
  bench: 'Banc',
  machine: 'Machine',
  cable: 'Poulie',
  box: 'Box, marche',
};

export const runStepLabels: Record<RunStepKind, string> = {
  warmup: 'Échauffement',
  run: 'Course',
  recovery: 'Récupération',
  cooldown: 'Retour au calme',
};

export const recordLabels: Record<RunningRecordKey, string> = {
  '5k': '5 km',
  '10k': '10 km',
  half: 'Semi-marathon',
  marathon: 'Marathon',
};

/** Échelle d'effort perçu CR-10, libellés courts. */
export const rpeLabels: Record<number, string> = {
  1: 'Très facile',
  2: 'Facile',
  3: 'Modéré',
  4: 'Un peu dur',
  5: 'Dur',
  6: 'Dur +',
  7: 'Très dur',
  8: 'Très dur +',
  9: 'Presque max',
  10: 'Maximal',
};

export const fatigueLabels: Record<number, string> = {
  1: 'En forme',
  2: 'Légère',
  3: 'Modérée',
  4: 'Marquée',
  5: 'Épuisé',
};

const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];
const SHORT_MONTHS = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
];
const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

/** « mardi 1 décembre » (sans dépendre de l'Intl du moteur JS). */
export function longDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}
/** « 1 déc. » */
export function shortDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${d.getUTCDate()} ${SHORT_MONTHS[d.getUTCMonth()]}`;
}
/** « décembre 2026 » */
export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return `${MONTHS[m - 1]} ${y}`;
}
/** JJ/MM/AAAA ↔ AAAA-MM-JJ */
export const isoToFr = (iso: string) => iso.split('-').reverse().join('/');
