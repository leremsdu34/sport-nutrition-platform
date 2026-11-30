import { describe, expect, it } from 'vitest';
import { consentInputSchema, profileUpdateSchema, signUpSchema } from './index';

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
