import type {
  ComputedLine,
  DayTemplateProposalPayload,
  FoodLike,
  MealProposalPayload,
  MemoryProposalPayload,
  ProposalComputed,
  ProposalKind,
  ProposalLine,
  ProposalTotals,
  TargetChangeProposalPayload,
  TargetField,
  ValidationLevel,
} from '@tandem/domain';
import {
  checkTargetsConsistency,
  foodLineNutrients,
  recipeLineNutrients,
  sumNutrients,
  algorithmTag,
  PORTION_ALGORITHM,
  TARGETS_ALGORITHM,
  type DayTargets,
  type RecipeNutrition,
} from '@tandem/nutrition-engine';
import type { CoachToolInput } from '@tandem/validation';
import {
  checkFoodSafety,
  fold,
  FOOD_SAFETY_ALGORITHM,
  type FoodSafetyProfile,
} from './food-safety';

/**
 * Contrôle des propositions du coach alimentaire (cahier § 10.4, Phase 0 § 12).
 * Claude propose ; ce module vérifie et recalcule avec le moteur nutritionnel. Les chiffres
 * affichés sur une carte viennent d'ici, jamais du modèle. Une proposition refusée revient à
 * Claude comme erreur d'outil, avec la raison, pour qu'il corrige.
 */
export const PROPOSAL_RULES = {
  /** Un repas se propose de la veille à deux semaines. */
  mealDaysBack: 1,
  mealDaysAhead: 14,
  /** Plancher d'une journée type ou d'un objectif d'énergie (pas de restriction sévère). */
  minDayEnergyKcal: 1200,
  /** Baisse maximale d'un objectif proposé par le coach, en une fois. */
  maxDecreaseRatio: 0.1,
  maxProteinG: 300,
} as const;

export const VALIDATION_POLICY: Record<ProposalKind, ValidationLevel> = {
  meal: 'confirm',
  day_template: 'confirm',
  memory: 'confirm',
  target_change: 'confirm_explicit',
  // Calculé selon l'ampleur du changement (training-proposals.ts) : simple ou explicite.
  training_change: 'confirm',
  // Idem pour un plan alimentaire daté (nutrition-plan.ts).
  nutrition_plan: 'confirm',
};

export interface CatalogFood {
  food: FoodLike;
  /** Code de la base (ciqual, off, user…), affiché sur la carte. */
  source: string;
}

export interface CatalogRecipe {
  id: string;
  name: string;
  nutrition: RecipeNutrition;
  ingredientNames: readonly string[];
}

export interface DayTypeInfo extends DayTargets {
  id: string;
  name: string;
  category: string;
  updated_at: string;
}

export interface ProposalContext {
  /** Date locale du jour (AAAA-MM-JJ). */
  today: string;
  foods: ReadonlyMap<string, CatalogFood>;
  recipes: ReadonlyMap<string, CatalogRecipe>;
  safety: FoodSafetyProfile;
  dayTypes: readonly DayTypeInfo[];
  /** Objectifs du jour du repas proposé, quand un type de journée s'applique. */
  dayTargets?: DayTargets | null;
}

export type ProposalCheck<P> =
  | {
      ok: true;
      payload: P;
      computed: ProposalComputed;
      validationLevel: ValidationLevel;
      algorithms: string[];
    }
  | { ok: false; errors: string[] };

const SAFETY_TAG = algorithmTag(FOOD_SAFETY_ALGORITHM);
const round1 = (v: number) => Math.round(v * 10) / 10;

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

interface LinesResult {
  lines: ComputedLine[];
  totals: ProposalTotals;
  errors: string[];
  warnings: string[];
}

/** Recalcule des lignes avec le moteur et applique le garde-fou allergies / régime. */
export function computeProposalLines(
  items: readonly ProposalLine[],
  ctx: ProposalContext,
): LinesResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const lines: ComputedLine[] = [];
  const values = [];
  for (const it of items) {
    if (it.food_item_id) {
      const f = ctx.foods.get(it.food_item_id);
      if (!f) {
        errors.push(
          `Aliment inconnu (${it.food_item_id}) : utilise un identifiant renvoyé par search_foods.`,
        );
        continue;
      }
      for (const issue of checkFoodSafety({ name: f.food.name }, ctx.safety))
        errors.push(issue.message);
      const v = foodLineNutrients(f.food, it.grams);
      values.push(v);
      lines.push({
        ...it,
        name: f.food.name,
        source: f.source,
        energy_kcal: v.energy_kcal,
        protein_g: v.protein_g,
      });
    } else if (it.recipe_id) {
      const r = ctx.recipes.get(it.recipe_id);
      if (!r) {
        errors.push(
          `Recette inconnue (${it.recipe_id}) : utilise une recette de get_nutrition_library.`,
        );
        continue;
      }
      for (const issue of checkFoodSafety(
        { name: r.name, ingredientNames: r.ingredientNames },
        ctx.safety,
      )) {
        errors.push(issue.message);
      }
      const v = recipeLineNutrients(r.nutrition, it.grams);
      if (!v) {
        errors.push(
          `La recette « ${r.name} » n’a pas de poids : impossible de calculer ${it.grams} g.`,
        );
        continue;
      }
      values.push(v);
      lines.push({
        ...it,
        name: r.name,
        source: 'recipe',
        energy_kcal: v.energy_kcal,
        protein_g: v.protein_g,
      });
    }
  }
  const sum = sumNutrients(values);
  const totals: ProposalTotals = {
    energy_kcal: sum.energy_kcal === null ? null : Math.round(sum.energy_kcal),
    protein_g: sum.protein_g === null ? null : round1(sum.protein_g),
    carbs_g: sum.carbs_g === null ? null : round1(sum.carbs_g),
    fat_g: sum.fat_g === null ? null : round1(sum.fat_g),
    fiber_g: sum.fiber_g === null ? null : round1(sum.fiber_g),
    incomplete: sum.incomplete.filter((k) =>
      ['energy_kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g'].includes(k),
    ),
  };
  if (totals.incomplete.length) {
    warnings.push('Certaines valeurs manquent dans la base : les totaux sont des minimums.');
  }
  return { lines, totals, errors: [...new Set(errors)], warnings };
}

const safetyCheckLabel = (ctx: ProposalContext): string[] => {
  const out: string[] = [];
  if (ctx.safety.allergies.length)
    out.push('Allergies et intolérances déclarées vérifiées (relis l’étiquette).');
  if (ctx.safety.excludedFoods.length) out.push('Aliments exclus vérifiés.');
  if (ctx.safety.diet && ctx.safety.diet !== 'omnivore') out.push('Régime alimentaire vérifié.');
  return out;
};

export function validateMealProposal(
  input: CoachToolInput<'create_meal_proposal'>,
  ctx: ProposalContext,
): ProposalCheck<MealProposalPayload> {
  const errors: string[] = [];
  const min = addDays(ctx.today, -PROPOSAL_RULES.mealDaysBack);
  const max = addDays(ctx.today, PROPOSAL_RULES.mealDaysAhead);
  if (input.date < min || input.date > max) {
    errors.push(`Un repas se propose entre le ${min} et le ${max}.`);
  }
  const r = computeProposalLines(input.items, ctx);
  errors.push(...r.errors);
  if (errors.length) return { ok: false, errors };

  const checks = ['Valeurs calculées par le moteur nutritionnel.', ...safetyCheckLabel(ctx)];
  const computed: ProposalComputed = {
    lines: r.lines,
    totals: r.totals,
    dayTargets: ctx.dayTargets
      ? {
          energy_kcal: ctx.dayTargets.energy_kcal,
          protein_g: ctx.dayTargets.protein_g,
          carbs_g: ctx.dayTargets.carbs_g,
          fat_g: ctx.dayTargets.fat_g,
          fiber_g: ctx.dayTargets.fiber_g,
        }
      : null,
    checks,
    warnings: r.warnings,
  };
  return {
    ok: true,
    payload: {
      date: input.date,
      meal_slot: input.meal_slot,
      meal_label: input.meal_label,
      items: input.items.map(copyLine),
    },
    computed,
    validationLevel: VALIDATION_POLICY.meal,
    algorithms: [algorithmTag(PORTION_ALGORITHM), SAFETY_TAG],
  };
}

const copyLine = (l: ProposalLine): ProposalLine => ({
  food_item_id: l.food_item_id,
  recipe_id: l.recipe_id,
  grams: l.grams,
});

export function validateDayTemplateProposal(
  input: CoachToolInput<'create_day_template_proposal'>,
  ctx: ProposalContext,
): ProposalCheck<DayTemplateProposalPayload> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const meals: NonNullable<ProposalComputed['meals']> = [];
  const allLines: ProposalLine[] = [];
  for (const m of input.meals) {
    const r = computeProposalLines(m.items, ctx);
    errors.push(...r.errors);
    warnings.push(...r.warnings);
    meals.push({
      meal_slot: m.meal_slot,
      meal_label: m.meal_label,
      totals: r.totals,
      lines: r.lines,
    });
    allLines.push(...m.items);
  }
  const day = computeProposalLines(allLines, ctx);
  if (
    day.errors.length === 0 &&
    day.totals.energy_kcal !== null &&
    day.totals.energy_kcal < PROPOSAL_RULES.minDayEnergyKcal
  ) {
    errors.push(
      `La journée apporte ${day.totals.energy_kcal} kcal : sous ${PROPOSAL_RULES.minDayEnergyKcal} kcal, le coach ne propose pas de journée type.`,
    );
  }
  const uniqueErrors = [...new Set(errors)];
  if (uniqueErrors.length) return { ok: false, errors: uniqueErrors };
  return {
    ok: true,
    payload: {
      name: input.name,
      category: input.category,
      notes: input.notes,
      meals: input.meals.map((m) => ({
        meal_slot: m.meal_slot,
        meal_label: m.meal_label,
        items: m.items.map(copyLine),
      })),
    },
    computed: {
      meals,
      totals: day.totals,
      checks: [
        'Valeurs calculées par le moteur nutritionnel.',
        `Énergie de la journée au-dessus de ${PROPOSAL_RULES.minDayEnergyKcal} kcal.`,
        ...safetyCheckLabel(ctx),
      ],
      warnings: [...new Set(warnings)],
    },
    validationLevel: VALIDATION_POLICY.day_template,
    algorithms: [algorithmTag(PORTION_ALGORITHM), SAFETY_TAG],
  };
}

const TARGET_FIELDS: readonly TargetField[] = [
  'energy_kcal',
  'protein_g',
  'carbs_g',
  'fat_g',
  'fiber_g',
];
const NO_DECREASE_CATEGORIES = ['rest', 'recovery'];

export function validateTargetChange(
  input: CoachToolInput<'propose_target_change'>,
  ctx: ProposalContext,
): ProposalCheck<TargetChangeProposalPayload> {
  const dt = ctx.dayTypes.find((d) => d.id === input.day_type_id);
  if (!dt)
    return {
      ok: false,
      errors: ['Type de journée inconnu : utilise un identifiant de get_nutrition_targets.'],
    };

  const targets: Partial<Record<TargetField, number>> = {};
  for (const k of TARGET_FIELDS) {
    const v = input[k];
    if (v !== null && v !== dt[k]) targets[k] = v;
  }
  if (Object.keys(targets).length === 0)
    return { ok: false, errors: ['Aucun objectif ne change.'] };

  const errors: string[] = [];
  const after = { ...pickTargets(dt), ...targets };
  if (after.energy_kcal !== null && after.energy_kcal < PROPOSAL_RULES.minDayEnergyKcal) {
    errors.push(
      `Un objectif sous ${PROPOSAL_RULES.minDayEnergyKcal} kcal n’est pas proposé par le coach.`,
    );
  }
  if (after.protein_g !== null && after.protein_g > PROPOSAL_RULES.maxProteinG) {
    errors.push(
      `Au-delà de ${PROPOSAL_RULES.maxProteinG} g de protéines, le coach ne propose pas.`,
    );
  }
  // Seule l'énergie est bornée à la baisse : les glucides suivent la charge (carb cycling).
  const before = dt.energy_kcal;
  const next = targets.energy_kcal;
  if (before !== null && next !== undefined && next < before) {
    if (NO_DECREASE_CATEGORIES.includes(dt.category)) {
      errors.push('Pas de baisse d’énergie proposée sur une journée de repos ou de récupération.');
    } else if ((before - next) / before > PROPOSAL_RULES.maxDecreaseRatio + 1e-9) {
      errors.push(
        `Baisse d’énergie trop forte : au plus ${Math.round(PROPOSAL_RULES.maxDecreaseRatio * 100)} % en une fois.`,
      );
    }
  }
  const consistency = checkTargetsConsistency(after);
  if (consistency.status === 'inconsistent') errors.push(consistency.message);
  if (errors.length) return { ok: false, errors };

  const tag = algorithmTag(TARGETS_ALGORITHM);
  return {
    ok: true,
    payload: {
      day_type_id: dt.id,
      targets,
      base_updated_at: dt.updated_at,
      algorithm_version: tag,
    },
    computed: {
      dayTypeName: dt.name,
      before: pickTargets(dt),
      after,
      checks: [
        consistency.message,
        `Énergie au-dessus de ${PROPOSAL_RULES.minDayEnergyKcal} kcal, baisse limitée à ${Math.round(PROPOSAL_RULES.maxDecreaseRatio * 100)} %.`,
      ],
      warnings: [],
    },
    validationLevel: VALIDATION_POLICY.target_change,
    algorithms: [tag, SAFETY_TAG],
  };
}

function pickTargets(t: DayTargets): Record<TargetField, number | null> {
  return {
    energy_kcal: t.energy_kcal,
    protein_g: t.protein_g,
    carbs_g: t.carbs_g,
    fat_g: t.fat_g,
    fiber_g: t.fiber_g,
  };
}

/** Une mémoire ne garde ni donnée de santé détaillée ni consigne de restriction (mots repliés). */
const MEMORY_FORBIDDEN =
  /(^| )(diagnostic|pathologie|maladie|traitement|medicament|jeune|jeuner|vomi|vomir|purge|laxatif)s?( |$)/;

export function validateMemoryProposal(
  input: CoachToolInput<'propose_memory_update'>,
  existingIds: ReadonlySet<string>,
): ProposalCheck<MemoryProposalPayload> {
  if (input.replaces_id && !existingIds.has(input.replaces_id)) {
    return { ok: false, errors: ['Élément de mémoire à remplacer introuvable.'] };
  }
  if (MEMORY_FORBIDDEN.test(fold(input.content))) {
    return {
      ok: false,
      errors: [
        'La mémoire du coach ne garde pas d’information médicale ni de pratique de restriction.',
      ],
    };
  }
  return {
    ok: true,
    payload: { category: input.category, content: input.content, replaces_id: input.replaces_id },
    computed: {
      checks: ['Tu pourras modifier ou supprimer cet élément dans Profil > Mémoire du coach.'],
      warnings: [],
    },
    validationLevel: VALIDATION_POLICY.memory,
    algorithms: [SAFETY_TAG],
  };
}
