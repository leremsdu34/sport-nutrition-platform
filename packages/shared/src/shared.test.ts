import { describe, expect, it } from 'vitest';
import { createLogger, err, ok, redact, roundTo } from './index';

describe('redact', () => {
  it('masque les clés sensibles à toute profondeur', () => {
    expect(redact({ email: 'a@b.fr', nested: { access_token: 'x', kcal: 2100 } })).toEqual({
      email: '[redacted]',
      nested: { access_token: '[redacted]', kcal: 2100 },
    });
  });
  it('masque les e-mails dans le texte libre', () => {
    expect(redact('échec pour jean@exemple.fr')).toBe('échec pour [redacted]');
  });
});

describe('createLogger', () => {
  it('n’écrit jamais de donnée personnelle', () => {
    const lines: unknown[] = [];
    const log = createLogger('auth', (_l, m, c) => lines.push(m, c));
    log.info('connexion de jean@exemple.fr', { password: 'secret', userId: 'u1' });
    expect(JSON.stringify(lines)).not.toMatch(/jean@|secret/);
    expect(JSON.stringify(lines)).toContain('u1');
  });
});

describe('Result et roundTo', () => {
  it('fonctionne', () => {
    expect(ok(1)).toEqual({ ok: true, value: 1 });
    expect(err('x')).toEqual({ ok: false, error: 'x' });
    expect(roundTo(0.1 + 0.2, 2)).toBe(0.3);
    expect(roundTo(1.005, 2)).toBe(1.01);
  });
});
