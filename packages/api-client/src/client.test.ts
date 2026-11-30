import { describe, expect, it } from 'vitest';
import { createTandemClient } from './client';

const jwt = (role: string) => `x.${btoa(JSON.stringify({ role })).replace(/=+$/, '')}.y`;

describe('createTandemClient', () => {
  it('exige une configuration', () => {
    expect(() => createTandemClient({ url: '', anonKey: '' })).toThrow(/manquante/);
  });
  it('refuse la clé service_role', () => {
    expect(() =>
      createTandemClient({ url: 'http://localhost:54321', anonKey: jwt('service_role') }),
    ).toThrow(/service_role/);
  });
  it('crée un client avec la clé anon', () => {
    expect(
      createTandemClient({ url: 'http://localhost:54321', anonKey: jwt('anon') }),
    ).toBeDefined();
  });
});
