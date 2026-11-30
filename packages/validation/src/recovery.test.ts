import { describe, expect, it } from 'vitest';
import {
  checkinDateSchema,
  checkinInputSchema,
  recoveryMetricsInputSchema,
  trainingPreferencesUpdateSchema,
} from './index';

const empty = {
  sleep_duration_min: null,
  sleep_quality: null,
  fatigue: null,
  stress: null,
  soreness: null,
  note: null,
};

describe('check-in', () => {
  it('accepte un check-in partiel', () => {
    expect(checkinInputSchema.safeParse({ ...empty, fatigue: 3 }).success).toBe(true);
  });
  it('refuse un check-in vide et les valeurs hors échelle', () => {
    expect(checkinInputSchema.safeParse(empty).success).toBe(false);
    expect(checkinInputSchema.safeParse({ ...empty, fatigue: 6 }).success).toBe(false);
    expect(checkinInputSchema.safeParse({ ...empty, sleep_duration_min: 2000 }).success).toBe(
      false,
    );
  });
  it('date : pas dans le futur au-delà d’un jour', () => {
    const s = checkinDateSchema('2026-11-30');
    expect(s.safeParse('2026-11-30').success).toBe(true);
    expect(s.safeParse('2026-12-01').success).toBe(true);
    expect(s.safeParse('2026-12-02').success).toBe(false);
  });
});

describe('mesures de récupération', () => {
  const m = { resting_hr: null, hrv_rmssd_ms: null, pain_area: null, pain_level: null };
  it('valide', () => {
    expect(
      recoveryMetricsInputSchema.safeParse({ ...m, resting_hr: 52, hrv_rmssd_ms: 61.5 }).success,
    ).toBe(true);
  });
  it('douleur sans zone, mesure vide, bornes', () => {
    expect(recoveryMetricsInputSchema.safeParse({ ...m, pain_level: 4 }).success).toBe(false);
    expect(recoveryMetricsInputSchema.safeParse(m).success).toBe(false);
    expect(recoveryMetricsInputSchema.safeParse({ ...m, resting_hr: 10 }).success).toBe(false);
    expect(recoveryMetricsInputSchema.safeParse({ ...m, hrv_rmssd_ms: 61.55 }).success).toBe(false);
  });
});

describe('sensibilité des alertes', () => {
  it('valeurs connues seulement', () => {
    expect(trainingPreferencesUpdateSchema.safeParse({ load_sensitivity: 'relaxed' }).success).toBe(
      true,
    );
    expect(trainingPreferencesUpdateSchema.safeParse({ load_sensitivity: 'max' }).success).toBe(
      false,
    );
  });
});
