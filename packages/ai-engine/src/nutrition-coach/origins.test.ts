import { describe, expect, it } from 'vitest';
import { allowOriginHeader, originAllowed, parseAllowedOrigins } from './origins';

describe('origines autorisées (CORS)', () => {
  const allowed = parseAllowedOrigins(
    ' https://sport-nutrition-platform-*-faucon1.vercel.app/ ,http://localhost:8081',
  );

  it('accepte une URL de déploiement Vercel qui change à chaque build', () => {
    expect(
      originAllowed('https://sport-nutrition-platform-4sqha2ieh-faucon1.vercel.app', allowed),
    ).toBe(true);
    expect(originAllowed('http://localhost:8081', allowed)).toBe(true);
  });

  it('refuse les autres hôtes, sous-domaines et schémas', () => {
    for (const o of [
      'https://evil.example',
      'https://sport-nutrition-platform-a.b-faucon1.vercel.app',
      'https://sport-nutrition-platform--faucon1.vercel.app',
      'http://sport-nutrition-platform-x-faucon1.vercel.app',
      'https://sport-nutrition-platform-x-faucon1.vercel.app.evil.example',
      '',
    ])
      expect(originAllowed(o, allowed)).toBe(false);
  });

  it('renvoie l’origine autorisée, sinon la première origine fixe', () => {
    const o = 'https://sport-nutrition-platform-abc-faucon1.vercel.app';
    expect(allowOriginHeader(o, allowed)).toBe(o);
    expect(allowOriginHeader('https://evil.example', allowed)).toBe('http://localhost:8081');
  });

  it('localhost par défaut', () => {
    expect(parseAllowedOrigins(undefined)).toEqual(['http://localhost:8081']);
  });
});
