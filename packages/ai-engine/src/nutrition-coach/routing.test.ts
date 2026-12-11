import { describe, expect, it } from 'vitest';
import { coachPriority, geminiChain, GEMINI_ROUTES } from './routing';

const base = { brief: null, preset: null, mealContext: false, documents: false };

describe('choix du modèle selon la demande', () => {
  it('séances d’abord, puis repas, puis bilans', () => {
    expect(coachPriority({ ...base, coach: 'sport' })).toBe(1);
    expect(coachPriority({ ...base, coach: 'sport', brief: 'session' })).toBe(1);
    expect(coachPriority({ ...base, coach: 'global', documents: true })).toBe(1);
    expect(coachPriority({ ...base, coach: 'nutrition', brief: 'meal' })).toBe(2);
    expect(coachPriority({ ...base, coach: 'nutrition', mealContext: true })).toBe(2);
    expect(coachPriority({ ...base, coach: 'global' })).toBe(2);
    expect(coachPriority({ ...base, coach: 'global', brief: 'day' })).toBe(3);
    expect(coachPriority({ ...base, coach: 'global', preset: 'daily_review' })).toBe(3);
    expect(coachPriority({ ...base, coach: 'sport', preset: 'weekly_review' })).toBe(3);
  });

  it('le meilleur modèle est réservé à l’analyse des séances', () => {
    const best = GEMINI_ROUTES[1][0]!;
    expect(GEMINI_ROUTES[2]).not.toContain(best);
    expect(GEMINI_ROUTES[3]).not.toContain(best);
    expect(GEMINI_ROUTES[3]).not.toContain(GEMINI_ROUTES[2][0]);
    // Chaque chaîne finit par les Flash-Lite (quotas plus larges).
    for (const p of [1, 2, 3] as const) expect(GEMINI_ROUTES[p].at(-1)).toMatch(/lite/);
  });

  it('modèle imposé et modèles de repli configurés', () => {
    expect(geminiChain(2, 'x', ['y'])).toEqual(['x', 'y']);
    expect(geminiChain(3, null, ['gemini-flash-lite-latest', 'z']).at(-1)).toBe('z');
  });
});
