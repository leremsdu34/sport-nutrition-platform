import { DAY_CATEGORIES, MEAL_SLOTS, MEMORY_CATEGORIES } from '@tandem/domain';
import { z } from 'zod';

/**
 * Schémas du coach alimentaire (Phase 7) : requête de l'app vers l'Edge Function, et entrées
 * des outils de Claude. Les entrées d'outils sont revalidées ici même si l'API les contraint
 * déjà (strict: true) : une sortie de modèle reste une donnée non fiable (cahier § 16.1).
 */
const isoDate = z.iso.date();
const uuid = z.uuid();
const text = (min: number, max: number) => z.string().trim().min(min).max(max);

// ---------- Requête de l'app ----------
export const COACH_PRESETS = ['daily_review', 'weekly_review'] as const;
export type CoachPreset = (typeof COACH_PRESETS)[number];

export const coachMessageRequestSchema = z.object({
  conversation_id: uuid.nullable().optional(),
  message: text(1, 2000),
  /** Écran d'où l'utilisateur parle au coach (contexte, cahier § 17). */
  screen: z
    .string()
    .regex(/^[a-z0-9/_-]{1,60}$/)
    .nullable()
    .optional(),
  /** Bilan demandé depuis un bouton : effort plus élevé, mêmes règles. */
  preset: z.enum(COACH_PRESETS).nullable().optional(),
});
export type CoachMessageRequest = z.infer<typeof coachMessageRequestSchema>;

export const coachMemoryInputSchema = z.object({
  category: z.enum(MEMORY_CATEGORIES),
  content: text(1, 500),
});
export type CoachMemoryInput = z.infer<typeof coachMemoryInputSchema>;

// ---------- Entrées des outils de Claude ----------
const dayRange = (maxDays: number) =>
  z
    .object({ from: isoDate, to: isoDate })
    .strict()
    .refine((r) => r.from <= r.to, 'from doit précéder to')
    .refine(
      (r) => (Date.parse(r.to) - Date.parse(r.from)) / 86_400_000 < maxDays,
      `au plus ${maxDays} jours`,
    );

export const proposalLineSchema = z
  .object({
    food_item_id: uuid.nullable(),
    recipe_id: uuid.nullable(),
    grams: z.number().min(1).max(1500),
  })
  .strict()
  .refine((l) => (l.food_item_id === null) !== (l.recipe_id === null), 'un aliment OU une recette');

const mealLabel = text(1, 40).nullable();

export const coachToolInputSchemas = {
  get_user_profile: z.object({}).strict(),
  get_coach_memory: z.object({}).strict(),
  get_nutrition_library: z.object({}).strict(),
  get_training_schedule: dayRange(31),
  get_nutrition_targets: z.object({ date: isoDate }).strict(),
  get_food_diary: dayRange(14),
  get_weekly_nutrition_summary: dayRange(31),
  search_foods: z
    .object({ query: text(2, 80), limit: z.number().int().min(1).max(15).nullable() })
    .strict(),
  calculate_nutrition_summary: z
    .object({ items: z.array(proposalLineSchema).min(1).max(40) })
    .strict(),
  create_meal_proposal: z
    .object({
      title: text(1, 120),
      rationale: text(1, 1500),
      date: isoDate,
      meal_slot: z.enum(MEAL_SLOTS),
      meal_label: mealLabel,
      items: z.array(proposalLineSchema).min(1).max(15),
    })
    .strict(),
  create_day_template_proposal: z
    .object({
      title: text(1, 120),
      rationale: text(1, 1500),
      name: text(1, 60),
      category: z.enum(DAY_CATEGORIES),
      notes: text(1, 1000).nullable(),
      meals: z
        .array(
          z
            .object({
              meal_slot: z.enum(MEAL_SLOTS),
              meal_label: mealLabel,
              items: z.array(proposalLineSchema).min(1).max(15),
            })
            .strict(),
        )
        .min(2)
        .max(8),
    })
    .strict(),
  propose_target_change: z
    .object({
      title: text(1, 120),
      rationale: text(1, 1500),
      day_type_id: uuid,
      energy_kcal: z.number().int().min(800).max(8000).nullable(),
      protein_g: z.number().min(0).max(500).nullable(),
      carbs_g: z.number().min(0).max(1500).nullable(),
      fat_g: z.number().min(0).max(400).nullable(),
      fiber_g: z.number().min(0).max(150).nullable(),
    })
    .strict(),
  propose_memory_update: z
    .object({
      category: z.enum(MEMORY_CATEGORIES),
      content: text(1, 300),
      replaces_id: uuid.nullable(),
    })
    .strict(),
} as const;

export type CoachToolName = keyof typeof coachToolInputSchemas;
export type CoachToolInput<N extends CoachToolName> = z.infer<(typeof coachToolInputSchemas)[N]>;
export type ProposalLineInput = z.infer<typeof proposalLineSchema>;
