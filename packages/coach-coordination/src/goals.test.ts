import { describe, expect, it } from 'vitest';
import { detectGoalConflicts } from './goals';

describe('detectGoalConflicts', () => {
  it('aucun conflit pour des objectifs compatibles', () => {
    expect(detectGoalConflicts(['performance', 'endurance', 'mobility'])).toEqual([]);
    expect(detectGoalConflicts([])).toEqual([]);
  });
  it('perte de gras + prise de muscle → propose la recomposition', () => {
    const [c] = detectGoalConflicts(['muscle_gain', 'strength', 'fat_loss']);
    expect(c?.code).toBe('fat_loss_and_muscle_gain');
    expect(c?.suggestion).toBe('recomposition');
  });
  it('pas de doublon si la recomposition est déjà choisie', () => {
    expect(detectGoalConflicts(['recomposition', 'fat_loss', 'muscle_gain'])).toEqual([]);
  });
  it('maintien contradictoire avec un changement de composition', () => {
    const r = detectGoalConflicts(['maintenance', 'fat_loss']);
    expect(r.map((c) => c.code)).toEqual(['maintenance_with_body_change']);
    expect(r[0]?.goals).toEqual(['maintenance', 'fat_loss']);
  });
  it('déterministe', () => {
    const g = ['fat_loss', 'muscle_gain', 'maintenance'] as const;
    expect(detectGoalConflicts(g)).toEqual(detectGoalConflicts(g));
  });
});
