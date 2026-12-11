import { describe, expect, it } from 'vitest';
import { matchesFoodQuery, normalizeFoodText, rankHabitualFoods } from './index';

describe('aliments habituels dans la recherche', () => {
  it('compare sans accents ni majuscules', () => {
    expect(normalizeFoodText('  Pâtes  complètes, cuites ')).toBe('pates completes cuites');
  });

  it('trouve un aliment par le début de chaque mot tapé, dans le désordre', () => {
    expect(matchesFoodQuery('pou bla', 'Blanc de poulet cuit')).toBe(true);
    expect(matchesFoodQuery('yaou', 'Yaourt nature')).toBe(true);
    expect(matchesFoodQuery('skyr', 'Nature', 'Skyr Siggi’s')).toBe(true);
    expect(matchesFoodQuery('oulet', 'Blanc de poulet')).toBe(false);
    expect(matchesFoodQuery('riz poulet', 'Riz basmati')).toBe(false);
    expect(matchesFoodQuery('  ', 'Riz')).toBe(false);
  });

  it('met les plus souvent notés en premier, puis les plus récents', () => {
    const foods = [
      { name: 'Riz basmati cuit', count: 1 },
      { name: 'Pomme', count: 4 },
      { name: 'Riz complet', count: 3 },
      { name: 'Galette de riz', count: 1 },
    ];
    expect(rankHabitualFoods('riz', foods).map((f) => f.name)).toEqual([
      'Riz complet',
      'Riz basmati cuit',
      'Galette de riz',
    ]);
    expect(rankHabitualFoods('riz', foods, 2)).toHaveLength(2);
    expect(rankHabitualFoods('banane', foods)).toEqual([]);
  });
});
