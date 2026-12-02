import { describe, expect, it } from 'vitest';
import {
  consentInputSchema,
  preferencesUpdateSchema,
  profileUpdateSchema,
  signUpSchema,
} from './index';

describe('signUpSchema', () => {
  it('accepte un mot de passe fort et normalise l’e-mail', () => {
    const r = signUpSchema.parse({
      email: ' Remi@Exemple.FR ',
      password: 'tandem2026!',
      passwordConfirm: 'tandem2026!',
    });
    expect(r.email).toBe('remi@exemple.fr');
  });
  it('refuse un mot de passe faible ou non confirmé', () => {
    expect(
      signUpSchema.safeParse({ email: 'a@b.fr', password: 'court1', passwordConfirm: 'court1' })
        .success,
    ).toBe(false);
    expect(
      signUpSchema.safeParse({
        email: 'a@b.fr',
        password: 'tandem2026!',
        passwordConfirm: 'autre2026!',
      }).success,
    ).toBe(false);
  });
});

describe('profileUpdateSchema', () => {
  it('reprend les bornes de la base', () => {
    expect(profileUpdateSchema.safeParse({ height_m: 1.78 }).success).toBe(true);
    expect(profileUpdateSchema.safeParse({ height_m: 178 }).success).toBe(false);
  });
});

describe('consentInputSchema', () => {
  it('n’accepte que les types connus', () => {
    expect(
      consentInputSchema.safeParse({
        consent_type: 'ai_coach',
        document_version: '1.0',
        granted: true,
      }).success,
    ).toBe(true);
    expect(
      consentInputSchema.safeParse({
        consent_type: 'marketing',
        document_version: '1.0',
        granted: true,
      }).success,
    ).toBe(false);
  });
});

describe('profil Phase 3', () => {
  it('date de naissance JJ/MM/AAAA, âge minimal', async () => {
    const { birthDateInputSchema } = await import('./profile');
    const s = birthDateInputSchema('2026-11-30');
    expect(s.parse('15/06/1990')).toBe('1990-06-15');
    expect(s.safeParse('31/02/1990').success).toBe(false);
    expect(s.safeParse('1990-06-15').success).toBe(false);
    expect(s.safeParse('30/11/2011').success).toBe(true);
    expect(s.safeParse('01/12/2011').success).toBe(false);
  });

  it('objectifs uniques, 9 au plus', async () => {
    const { goalsInputSchema } = await import('./profile');
    expect(goalsInputSchema.safeParse(['performance', 'fat_loss']).success).toBe(true);
    expect(goalsInputSchema.safeParse(['fat_loss', 'fat_loss']).success).toBe(false);
    expect(goalsInputSchema.safeParse(['flying']).success).toBe(false);
  });

  it('listes d’aliments saisies au clavier', async () => {
    const { foodListInputSchema } = await import('./profile');
    expect(foodListInputSchema.parse(' coriandre, céleri ;\nchou ,')).toEqual([
      'coriandre',
      'céleri',
      'chou',
    ]);
    expect(foodListInputSchema.safeParse('Chou, chou').success).toBe(false);
  });

  it('horaires de repas et nombres décimaux', async () => {
    const { nutritionPreferencesUpdateSchema, decimalInputSchema } = await import('./profile');
    expect(
      nutritionPreferencesUpdateSchema.safeParse({ meal_times: ['07:30', '12:00'] }).success,
    ).toBe(true);
    expect(nutritionPreferencesUpdateSchema.safeParse({ meal_times: ['24:00'] }).success).toBe(
      false,
    );
    expect(decimalInputSchema.parse('72,5')).toBe(72.5);
    expect(decimalInputSchema.safeParse('72kg').success).toBe(false);
  });

  it('contraintes : cohérence catégorie, allergène, zone, dates', async () => {
    const { constraintInputSchema } = await import('./profile');
    const base = {
      category: 'allergy',
      label: 'Arachide',
      details: null,
      allergen: 'peanuts',
      body_area: null,
      severity: 'severe',
      starts_on: null,
      ends_on: null,
      is_active: true,
    } as const;
    expect(constraintInputSchema.safeParse(base).success).toBe(true);
    expect(constraintInputSchema.safeParse({ ...base, category: 'schedule' }).success).toBe(false);
    expect(
      constraintInputSchema.safeParse({ ...base, allergen: null, body_area: 'knee' }).success,
    ).toBe(false);
    expect(
      constraintInputSchema.safeParse({ ...base, starts_on: '2026-11-10', ends_on: '2026-11-01' })
        .success,
    ).toBe(false);
  });

  it('disponibilités : jours ISO uniques', async () => {
    const { trainingPreferencesUpdateSchema } = await import('./profile');
    expect(trainingPreferencesUpdateSchema.safeParse({ available_days: [1, 3, 6] }).success).toBe(
      true,
    );
    expect(trainingPreferencesUpdateSchema.safeParse({ available_days: [8] }).success).toBe(false);
    expect(trainingPreferencesUpdateSchema.safeParse({ available_days: [1, 1] }).success).toBe(
      false,
    );
  });
});

describe('preferencesUpdateSchema : rappels', () => {
  it('accepte des heures dans les plages et retire les secondes lues en base', () => {
    expect(
      preferencesUpdateSchema.parse({ reminder_morning: '07:15:00', reminder_evening: '21:00' }),
    ).toEqual({ reminder_morning: '07:15', reminder_evening: '21:00' });
  });
  it('refuse une heure hors plage ou mal écrite', () => {
    expect(preferencesUpdateSchema.safeParse({ reminder_morning: '04:30' }).success).toBe(false);
    expect(preferencesUpdateSchema.safeParse({ reminder_evening: '23:15' }).success).toBe(false);
    expect(preferencesUpdateSchema.safeParse({ reminder_morning: '8h' }).success).toBe(false);
  });
});
