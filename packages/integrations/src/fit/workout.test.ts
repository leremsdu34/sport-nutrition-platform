import { describe, expect, it } from 'vitest';
import { decodeFit, FIT_EPOCH_S } from './decoder';
import {
  encodeWorkoutFit,
  FIT_DURATION,
  FIT_INTENSITY,
  FIT_TARGET,
  FIT_WORKOUT_MESG,
  workoutFileName,
  workoutSteps,
} from './workout';

const ALL = new Set<number>(Object.values(FIT_WORKOUT_MESG));
const decode = (b: Uint8Array) => decodeFit(b, { messages: ALL }).messages;
const at = new Date('2026-12-01T10:00:00Z');

describe('séance FIT (workout)', () => {
  it('fractionné : échauffement, 6 × (800 m à allure + récup), retour au calme', () => {
    const bytes = encodeWorkoutFit({
      name: 'Fractionné 6 × 800 m',
      sport: 'running',
      plannedDurationMin: 50,
      createdAt: at,
      structure: [
        { kind: 'warmup', duration_s: 900 },
        {
          kind: 'repeat',
          times: 6,
          steps: [
            { kind: 'run', distance_m: 800, pace_min_s_per_km: 240, pace_max_s_per_km: 250 },
            { kind: 'recovery', duration_s: 120 },
          ],
        },
        { kind: 'cooldown', duration_s: 600, note: 'Très facile' },
      ],
    });
    // Fichier valide : signature, tailles et CRC vérifiés par le décodeur.
    const msgs = decode(bytes);
    const fileId = msgs.find((m) => m.num === 0)!;
    expect(fileId.fields.get(0)).toBe(5); // fichier « workout »
    expect(fileId.fields.get(4)).toBe(Math.floor(at.getTime() / 1000) - FIT_EPOCH_S);
    const workout = msgs.find((m) => m.num === 26)!;
    expect(workout.fields.get(8)).toBe('Fractionné 6 × 800 m');
    expect(workout.fields.get(4)).toBe(1); // course à pied
    expect(workout.fields.get(6)).toBe(5);

    const steps = msgs.filter((m) => m.num === 27).map((m) => m.fields);
    expect(steps.map((s) => s.get(254))).toEqual([0, 1, 2, 3, 4]);
    expect(steps.map((s) => s.get(1))).toEqual([
      FIT_DURATION.time,
      FIT_DURATION.distance,
      FIT_DURATION.time,
      FIT_DURATION.repeatUntilStepsCmplt,
      FIT_DURATION.time,
    ]);
    expect(steps[0]?.get(2)).toBe(900_000); // ms
    expect(steps[1]?.get(2)).toBe(80_000); // cm
    // 4:00/km = 4,167 m/s ; 4:10/km = 4,000 m/s (× 1000).
    expect(steps[1]?.get(3)).toBe(FIT_TARGET.speed);
    expect(steps[1]?.get(5)).toBe(4000);
    expect(steps[1]?.get(6)).toBe(4167);
    expect(steps[2]?.get(7)).toBe(FIT_INTENSITY.recovery);
    // Répéter depuis le pas 1, 6 fois.
    expect(steps[3]?.get(2)).toBe(1);
    expect(steps[3]?.get(4)).toBe(6);
    expect(steps[4]?.get(7)).toBe(FIT_INTENSITY.cooldown);
    expect(steps[4]?.get(8)).toBe('Très facile');
  });

  it('musculation : exercice en répétitions, repos, répété par séries', () => {
    const steps = workoutSteps({
      name: 'Haut du corps',
      sport: 'strength_training',
      plannedDurationMin: 45,
      exerciseNames: new Map([['e1', 'Pompes']]),
      structure: [
        { kind: 'exercise', exercise_id: 'e1', sets: 4, reps: 12, rest_s: 60, load_kg: 10.5 },
        { kind: 'exercise', exercise_id: 'e2', sets: 1, duration_s: 45 },
      ],
    });
    expect(steps.map((s) => [s.name, s.durationType, s.durationValue, s.targetValue])).toEqual([
      ['Pompes', FIT_DURATION.reps, 12, 0],
      ['Repos', FIT_DURATION.time, 60_000, 0],
      [null, FIT_DURATION.repeatUntilStepsCmplt, 0, 4],
      ['Exercice', FIT_DURATION.time, 45_000, 0],
    ]);
    expect(steps[0]?.notes).toBe('10,5 kg');
    const bytes = encodeWorkoutFit({
      name: 'Haut du corps',
      sport: 'strength_training',
      plannedDurationMin: 45,
      structure: [],
      createdAt: at,
    });
    const w = decode(bytes).find((m) => m.num === 26)!;
    expect([w.fields.get(4), w.fields.get(11)]).toEqual([10, 20]);
  });

  it('sans structure : un pas unique de la durée prévue, ou fin manuelle', () => {
    expect(
      workoutSteps({ name: 'Tennis', sport: 'tennis', plannedDurationMin: 90, structure: [] }),
    ).toMatchObject([{ durationType: FIT_DURATION.time, durationValue: 5_400_000 }]);
    const open = encodeWorkoutFit({
      name: 'Libre',
      sport: 'other',
      plannedDurationMin: null,
      structure: [],
      createdAt: at,
    });
    const s = decode(open).find((m) => m.num === 27)!;
    expect(s.fields.get(1)).toBe(FIT_DURATION.open);
    expect(s.fields.get(2)).toBeNull(); // valeur invalide du protocole, jamais inventée
  });

  it('tronque un nom long sans couper un caractère', () => {
    const bytes = encodeWorkoutFit({
      name: 'é'.repeat(60),
      sport: 'running',
      plannedDurationMin: 30,
      structure: [],
      createdAt: at,
    });
    const name = decode(bytes)
      .find((m) => m.num === 26)!
      .fields.get(8) as string;
    expect(name).toBe('é'.repeat(31));
  });

  it('nom de fichier sûr', () => {
    expect(workoutFileName('Fractionné 6 × 800 m', '2026-12-03')).toBe(
      '2026-12-03-Fractionne-6-800-m.fit',
    );
    expect(workoutFileName('***', '2026-12-03')).toBe('2026-12-03-seance.fit');
  });
});
