import { describe, expect, it } from 'vitest';
import { createLogger, err, inputsHash, ok, redact, roundTo, sha256Hex } from './index';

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

describe('sha256Hex / inputsHash', () => {
  it('vecteurs de référence FIPS 180-2', () => {
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
    // UTF-8 multi-octets et plusieurs blocs (valeurs de node:crypto)
    expect(sha256Hex('récupération ⚡ 🎾')).toBe(
      'b2d944694787ddfba4a8f8368b1133d279e06be4c266278a040b6a709a16599d',
    );
    expect(sha256Hex('x'.repeat(1000))).toBe(
      '44f8354494a5ba03ba1792a8d3e9c534c47a9181980fde7a3f44b06ef2ae7c7f',
    );
  });
  it('indépendant de l’ordre des clés, sensible aux valeurs', () => {
    expect(inputsHash({ a: 1, b: [1, 2], c: undefined })).toBe(inputsHash({ b: [1, 2], a: 1 }));
    expect(inputsHash({ a: 1 })).not.toBe(inputsHash({ a: 2 }));
    expect(() => inputsHash({ a: Number.NaN })).toThrow(RangeError);
  });
});
