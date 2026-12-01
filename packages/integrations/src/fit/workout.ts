import type { SportType, StructureItem } from '@tandem/domain';
import { FIT_EPOCH_S, fitCrc } from './decoder';

/**
 * Encodeur de séance d'entraînement au format FIT (fichier « workout », type 5), écrit pour
 * Tandem, sans dépendance. Le fichier se copie sur une montre Garmin branchée en USB, dans le
 * dossier GARMIN/NewFiles : la montre l'importe dans ses entraînements au débranchement.
 *
 * Messages : file_id, workout, workout_step (profil FIT public). Course : étapes en durée ou
 * distance, cible d'allure convertie en vitesse, répétitions (repeat_until_steps_cmplt).
 * Musculation : un pas par exercice (répétitions ou durée), repos, répété par séries.
 * Aucun chiffre n'est inventé : sans structure, la séance devient un pas unique (durée prévue
 * ou fin manuelle).
 */
export const FIT_WORKOUT_ALGORITHM = { id: 'integrations.fit_workout', version: '1.0.0' } as const;

/** Numéros du profil FIT utilisés. */
export const FIT_WORKOUT_MESG = { fileId: 0, workout: 26, workoutStep: 27 } as const;
export const FIT_FILE_TYPE_WORKOUT = 5;
const MANUFACTURER_DEVELOPMENT = 255;
/** Version du profil FIT annoncée dans l'en-tête (21.94). */
const PROFILE_VERSION = 2194;

export const FIT_DURATION = {
  time: 0,
  distance: 1,
  open: 5,
  repeatUntilStepsCmplt: 6,
  reps: 29,
} as const;
export const FIT_TARGET = { speed: 0, open: 2 } as const;
export const FIT_INTENSITY = { active: 0, rest: 1, warmup: 2, cooldown: 3, recovery: 4 } as const;

/** Sport et sous-sport FIT d'un sport Tandem. */
export const FIT_SPORT: Record<SportType, { sport: number; subSport: number }> = {
  running: { sport: 1, subSport: 0 },
  cycling: { sport: 2, subSport: 0 },
  swimming: { sport: 5, subSport: 0 },
  tennis: { sport: 8, subSport: 0 },
  strength_training: { sport: 10, subSport: 20 },
  yoga_mobility: { sport: 10, subSport: 43 },
  hiking: { sport: 17, subSport: 0 },
  team_sports: { sport: 0, subSport: 0 },
  other: { sport: 0, subSport: 0 },
};

export interface WorkoutStep {
  name: string | null;
  durationType: number;
  /** Durée en ms, distance en cm, répétitions, ou index du pas de retour (repeat). */
  durationValue: number | null;
  targetType: number;
  /** Nombre de répétitions pour un pas « repeat », sinon 0. */
  targetValue: number;
  /** Vitesse cible (m/s × 1000) basse et haute. */
  speedLow: number | null;
  speedHigh: number | null;
  intensity: number;
  notes: string | null;
}

export interface WorkoutInput {
  name: string;
  sport: SportType;
  structure: readonly StructureItem[];
  /** Durée prévue, utilisée seulement sans structure. */
  plannedDurationMin: number | null;
  /** Noms des exercices (id → nom) pour les séances de musculation. */
  exerciseNames?: ReadonlyMap<string, string>;
  createdAt?: Date;
}

const STEP_NAMES = {
  warmup: 'Échauffement',
  run: 'Course',
  recovery: 'Récupération',
  cooldown: 'Retour au calme',
} as const;

/** Allure (s/km) → vitesse FIT (m/s × 1000). */
const speedOf = (paceSPerKm: number) => Math.round((1000 / paceSPerKm) * 1000);

/** Pas FIT d'une séance structurée (pas « repeat » placés après les pas répétés). */
export function workoutSteps(input: WorkoutInput): WorkoutStep[] {
  const steps: WorkoutStep[] = [];
  const push = (s: WorkoutStep) => steps.push(s);
  const runStep = (
    s: Extract<StructureItem, { kind: 'warmup' | 'run' | 'recovery' | 'cooldown' }>,
  ) => {
    const byDistance = s.distance_m != null;
    const fast = s.pace_min_s_per_km ?? s.pace_max_s_per_km;
    const slow = s.pace_max_s_per_km ?? s.pace_min_s_per_km;
    const paced = fast != null && slow != null;
    push({
      name: STEP_NAMES[s.kind],
      durationType: byDistance
        ? FIT_DURATION.distance
        : s.duration_s != null
          ? FIT_DURATION.time
          : FIT_DURATION.open,
      durationValue: byDistance
        ? Math.round((s.distance_m as number) * 100)
        : s.duration_s != null
          ? s.duration_s * 1000
          : null,
      targetType: paced ? FIT_TARGET.speed : FIT_TARGET.open,
      targetValue: 0,
      speedLow: paced ? speedOf(slow) : null,
      speedHigh: paced ? speedOf(fast) : null,
      intensity: s.kind === 'run' ? FIT_INTENSITY.active : FIT_INTENSITY[s.kind],
      notes: s.note ?? null,
    });
  };
  const repeat = (from: number, times: number) =>
    push({
      name: null,
      durationType: FIT_DURATION.repeatUntilStepsCmplt,
      durationValue: from,
      targetType: FIT_TARGET.open,
      targetValue: times,
      speedLow: null,
      speedHigh: null,
      intensity: FIT_INTENSITY.active,
      notes: null,
    });

  for (const item of input.structure) {
    if (item.kind === 'repeat') {
      const from = steps.length;
      item.steps.forEach(runStep);
      repeat(from, item.times);
    } else if (item.kind === 'exercise') {
      const from = steps.length;
      const name = input.exerciseNames?.get(item.exercise_id) ?? 'Exercice';
      const load = item.load_kg != null ? `${String(item.load_kg).replace('.', ',')} kg` : null;
      push({
        name,
        durationType: item.reps != null ? FIT_DURATION.reps : FIT_DURATION.time,
        durationValue: item.reps != null ? item.reps : (item.duration_s ?? 0) * 1000,
        targetType: FIT_TARGET.open,
        targetValue: 0,
        speedLow: null,
        speedHigh: null,
        intensity: FIT_INTENSITY.active,
        notes: [load, item.tempo ? `tempo ${item.tempo}` : null].filter(Boolean).join(', ') || null,
      });
      if (item.rest_s) {
        push({
          name: 'Repos',
          durationType: FIT_DURATION.time,
          durationValue: item.rest_s * 1000,
          targetType: FIT_TARGET.open,
          targetValue: 0,
          speedLow: null,
          speedHigh: null,
          intensity: FIT_INTENSITY.rest,
          notes: null,
        });
      }
      if (item.sets > 1) repeat(from, item.sets);
    } else {
      runStep(item);
    }
  }
  if (!steps.length) {
    push({
      name: input.name,
      durationType: input.plannedDurationMin ? FIT_DURATION.time : FIT_DURATION.open,
      durationValue: input.plannedDurationMin ? input.plannedDurationMin * 60_000 : null,
      targetType: FIT_TARGET.open,
      targetValue: 0,
      speedLow: null,
      speedHigh: null,
      intensity: FIT_INTENSITY.active,
      notes: null,
    });
  }
  return steps;
}

// ---------- Écriture binaire ----------
const BASE = { enum: 0x00, uint16: 0x84, uint32: 0x86, string: 0x07, uint32z: 0x8c } as const;
const INVALID = { enum: 0xff, uint16: 0xffff, uint32: 0xffffffff, uint32z: 0 } as const;

type Field =
  | { num: number; type: 'enum' | 'uint16' | 'uint32' | 'uint32z'; value: number | null }
  | { num: number; type: 'string'; value: string | null };

/** Chaîne UTF-8 terminée par un zéro, tronquée sans couper un caractère. */
function utf8(s: string, maxBytes: number): Uint8Array {
  const all = new TextEncoder().encode(s);
  let end = Math.min(all.length, maxBytes - 1);
  while (end > 0 && end < all.length && ((all[end] as number) & 0xc0) === 0x80) end--;
  const out = new Uint8Array(end + 1);
  out.set(all.subarray(0, end));
  return out;
}

class Writer {
  private chunks: number[] = [];
  byte(v: number) {
    this.chunks.push(v & 0xff);
  }
  u16(v: number) {
    this.byte(v);
    this.byte(v >>> 8);
  }
  u32(v: number) {
    this.u16(v & 0xffff);
    this.u16(v >>> 16);
  }
  bytes(b: Uint8Array) {
    for (const x of b) this.byte(x);
  }
  get length() {
    return this.chunks.length;
  }
  toArray() {
    return Uint8Array.from(this.chunks);
  }
}

/**
 * Un message : définition (type local 0, redéfini à chaque message pour des chaînes de
 * longueur variable) puis données, petit-boutiste.
 */
function message(w: Writer, global: number, fields: readonly Field[]) {
  const encoded = fields.map((f) => {
    if (f.type === 'string') {
      const b = utf8(f.value ?? '', 64);
      return { f, size: b.length, base: BASE.string, data: b };
    }
    const size = f.type === 'enum' ? 1 : f.type === 'uint16' ? 2 : 4;
    return { f, size, base: BASE[f.type], data: null };
  });
  w.byte(0x40); // définition, type local 0
  w.byte(0); // réservé
  w.byte(0); // petit-boutiste
  w.u16(global);
  w.byte(encoded.length);
  for (const e of encoded) {
    w.byte(e.f.num);
    w.byte(e.size);
    w.byte(e.base);
  }
  w.byte(0x00); // données, type local 0
  for (const e of encoded) {
    if (e.data) {
      w.bytes(e.data);
      continue;
    }
    const f = e.f as Exclude<Field, { type: 'string' }>;
    const v = f.value ?? INVALID[f.type];
    if (f.type === 'enum') w.byte(v);
    else if (f.type === 'uint16') w.u16(v);
    else w.u32(v);
  }
}

/** Fichier FIT complet (en-tête 14 octets, messages, CRC). */
export function encodeWorkoutFit(input: WorkoutInput): Uint8Array {
  const steps = workoutSteps(input);
  const created = input.createdAt ?? new Date();
  const fitTime = Math.max(0, Math.floor(created.getTime() / 1000) - FIT_EPOCH_S);
  const { sport, subSport } = FIT_SPORT[input.sport];

  const body = new Writer();
  message(body, FIT_WORKOUT_MESG.fileId, [
    { num: 0, type: 'enum', value: FIT_FILE_TYPE_WORKOUT },
    { num: 1, type: 'uint16', value: MANUFACTURER_DEVELOPMENT },
    { num: 2, type: 'uint16', value: 0 },
    { num: 3, type: 'uint32z', value: (fitTime % 0xfffffffe) + 1 },
    { num: 4, type: 'uint32', value: fitTime },
  ]);
  message(body, FIT_WORKOUT_MESG.workout, [
    { num: 8, type: 'string', value: input.name },
    { num: 4, type: 'enum', value: sport },
    { num: 11, type: 'enum', value: subSport },
    { num: 6, type: 'uint16', value: steps.length },
  ]);
  steps.forEach((s, i) => {
    message(body, FIT_WORKOUT_MESG.workoutStep, [
      { num: 254, type: 'uint16', value: i },
      { num: 0, type: 'string', value: s.name },
      { num: 1, type: 'enum', value: s.durationType },
      { num: 2, type: 'uint32', value: s.durationValue },
      { num: 3, type: 'enum', value: s.targetType },
      { num: 4, type: 'uint32', value: s.targetValue },
      { num: 5, type: 'uint32', value: s.speedLow },
      { num: 6, type: 'uint32', value: s.speedHigh },
      { num: 7, type: 'enum', value: s.intensity },
      { num: 8, type: 'string', value: s.notes },
    ]);
  });
  const data = body.toArray();

  const out = new Uint8Array(14 + data.length + 2);
  const view = new DataView(out.buffer);
  out[0] = 14;
  out[1] = 0x20; // protocole 2.0
  view.setUint16(2, PROFILE_VERSION, true);
  view.setUint32(4, data.length, true);
  out.set([0x2e, 0x46, 0x49, 0x54], 8); // « .FIT »
  view.setUint16(12, fitCrc(out, 0, 12), true);
  out.set(data, 14);
  view.setUint16(14 + data.length, fitCrc(out, 0, 14 + data.length), true);
  return out;
}

/** Nom de fichier sûr pour la montre : lettres, chiffres, tirets. */
export function workoutFileName(name: string, date: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${date}-${slug || 'seance'}.fit`;
}
