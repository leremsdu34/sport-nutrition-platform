import type { GoalType } from '@tandem/domain';

/**
 * Cohérence des objectifs déclarés (cahier § 10.4 : détecter les contradictions).
 * Règle déterministe et explicable : le système signale, l'utilisateur décide.
 * Aucune correction automatique.
 */
export type GoalConflictCode = 'fat_loss_and_muscle_gain' | 'maintenance_with_body_change';

export interface GoalConflict {
  code: GoalConflictCode;
  goals: GoalType[];
  message: string;
  /** Objectif proposé en remplacement, à valider par l'utilisateur. */
  suggestion: GoalType | null;
}

export const GOAL_COHERENCE_ALGORITHM = { id: 'coordination.goal_coherence', version: '1.0.0' };

const BODY_CHANGE: readonly GoalType[] = ['fat_loss', 'muscle_gain', 'recomposition'];

export function detectGoalConflicts(goals: readonly GoalType[]): GoalConflict[] {
  const has = (g: GoalType) => goals.includes(g);
  const out: GoalConflict[] = [];

  if (has('fat_loss') && has('muscle_gain') && !has('recomposition')) {
    out.push({
      code: 'fat_loss_and_muscle_gain',
      goals: ['fat_loss', 'muscle_gain'],
      message:
        'Perdre du gras et prendre du muscle en même temps, c’est une recomposition corporelle : ' +
        'les apports énergétiques visés ne vont pas dans le même sens.',
      suggestion: 'recomposition',
    });
  }

  const changes = BODY_CHANGE.filter(has);
  if (has('maintenance') && changes.length > 0) {
    out.push({
      code: 'maintenance_with_body_change',
      goals: ['maintenance', ...changes],
      message:
        'Le maintien vise un poids stable, alors qu’un autre objectif cherche à le faire évoluer. ' +
        'Le coach suivra l’objectif le mieux classé.',
      suggestion: null,
    });
  }
  return out;
}
