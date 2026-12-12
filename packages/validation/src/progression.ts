import {
  ACTIVITY_GOAL_METRICS,
  GOAL_METRICS_BY_SPORT,
  PROGRESS_SPORTS,
  SPORT_LEVELS,
} from '@tandem/domain';
import { z } from 'zod';

/** Niveau déclaré pour une activité suivie dans Progression. */
export const activityLevelInputSchema = z.object({
  sport: z.enum(PROGRESS_SPORTS),
  level: z.enum(SPORT_LEVELS),
});
export type ActivityLevelInput = z.infer<typeof activityLevelInputSchema>;

/**
 * Objectif de progression : secondes (temps de course), mètres (distance par semaine),
 * kg (1RM estimé d'un exercice) ou nombre de séances par semaine.
 */
export const activityGoalInputSchema = z
  .object({
    sport: z.enum(PROGRESS_SPORTS),
    metric: z.enum(ACTIVITY_GOAL_METRICS),
    exercise_id: z.string().uuid().nullable().default(null),
    target_value: z.number().positive().max(99_999_999),
    target_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .default(null),
  })
  .superRefine((g, ctx) => {
    if (!GOAL_METRICS_BY_SPORT[g.sport].includes(g.metric))
      ctx.addIssue({
        code: 'custom',
        path: ['metric'],
        message: 'Objectif non prévu pour cette activité',
      });
    if ((g.metric === 'exercise_1rm') !== (g.exercise_id != null))
      ctx.addIssue({
        code: 'custom',
        path: ['exercise_id'],
        message: 'Choisis un exercice pour un objectif de charge',
      });
  });
export type ActivityGoalInput = z.input<typeof activityGoalInputSchema>;
