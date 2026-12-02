import { describe, expect, it } from 'vitest';
import { bodyGoalInputSchema, bodyMeasurementInputSchema } from './profile';

const empty = {
  weight_kg: null,
  body_fat_pct: null,
  body_fat_method: null,
  muscle_mass_kg: null,
  waist_cm: null,
  hip_cm: null,
  chest_cm: null,
  arm_cm: null,
  thigh_cm: null,
};

describe('mesure corporelle', () => {
  it('une seule valeur suffit', () => {
    expect(bodyMeasurementInputSchema.safeParse({ ...empty, waist_cm: 84 }).success).toBe(true);
    expect(bodyMeasurementInputSchema.safeParse(empty).success).toBe(false);
  });
  it('bornes et cohérence', () => {
    expect(bodyMeasurementInputSchema.safeParse({ ...empty, body_fat_pct: 80 }).success).toBe(
      false,
    );
    expect(
      bodyMeasurementInputSchema.safeParse({ ...empty, weight_kg: 78, body_fat_method: 'dexa' })
        .success,
    ).toBe(false);
    expect(
      bodyMeasurementInputSchema.safeParse({ ...empty, weight_kg: 60, muscle_mass_kg: 61 }).success,
    ).toBe(false);
  });
});

describe('cible', () => {
  it('au moins une cible, date ISO', () => {
    const none = {
      target_weight_kg: null,
      target_body_fat_pct: null,
      target_waist_cm: null,
      target_date: null,
    };
    expect(bodyGoalInputSchema.safeParse(none).success).toBe(false);
    expect(
      bodyGoalInputSchema.safeParse({ ...none, target_waist_cm: 80, target_date: '2027-03-01' })
        .success,
    ).toBe(true);
    expect(
      bodyGoalInputSchema.safeParse({ ...none, target_weight_kg: 74, target_date: '01/03/2027' })
        .success,
    ).toBe(false);
  });
});
