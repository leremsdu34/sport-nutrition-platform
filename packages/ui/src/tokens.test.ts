import { describe, expect, it } from 'vitest';
import { colorVariables, semantic } from './tokens';

/** Contraste WCAG 2.x */
function luminance(hex: string) {
  const c = [1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

describe('tokens', () => {
  it.each(['light', 'dark'] as const)('texte ≥ 4,5:1 sur fond et surface (%s)', (s) => {
    for (const fg of ['ink', 'ink-2'] as const) {
      for (const bg of ['bg', 'surface'] as const) {
        expect(contrast(semantic[fg][s], semantic[bg][s])).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it('n’a pas de jeton « danger » nutritionnel', () => {
    expect(Object.keys(semantic)).not.toContain('danger');
  });
  it('produit des variables RGB', () => {
    expect(colorVariables('light')['--color-sport']).toBe('36 64 214');
  });
});
