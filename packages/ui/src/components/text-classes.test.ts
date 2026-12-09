import { describe, expect, it } from 'vitest';
import { textClasses } from './text-classes';

describe('textClasses', () => {
  it('garde les classes de la variante sans surcharge', () => {
    expect(textClasses('title')).toBe('font-display text-title text-ink uppercase');
  });
  it('remplace la police, la taille et la couleur passées par l’appelant', () => {
    expect(textClasses('body', 'font-display text-[22px] text-bg')).toBe(
      'font-display text-[22px] text-bg',
    );
    expect(textClasses('caption', 'font-semibold text-sport')).toBe(
      'text-caption font-semibold text-sport',
    );
  });
  it('reconnaît une couleur avec opacité', () => {
    expect(textClasses('caption', 'text-surface/80')).toBe(
      'font-medium text-caption text-surface/80',
    );
  });
  it('n’enlève pas la taille de base pour une surcharge responsive', () => {
    expect(textClasses('title', 'flex-1 md:text-title-wide')).toBe(
      'font-display text-title text-ink uppercase flex-1 md:text-title-wide',
    );
  });
});
