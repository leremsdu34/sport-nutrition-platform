import {
  addDays,
  type CarbLevel,
  type DayCategory,
  type MealSlot,
  type NutritionPlanDayPayload,
  type NutritionPlanDayView,
  type NutritionPlanPayload,
  type ProposalLine,
  type SportType,
  type ValidationLevel,
} from '@tandem/domain';
import {
  algorithmTag,
  DAY_TYPE_SUGGESTION_ALGORITHM,
  PORTION_ALGORITHM,
  suggestDayType,
  SUGGESTION_THRESHOLDS,
} from '@tandem/nutrition-engine';
import type { NutritionPlanInput } from '@tandem/validation';
import { FOOD_SAFETY_ALGORITHM } from './food-safety';
import {
  computeProposalLines,
  PROPOSAL_RULES,
  type ProposalCheck,
  type ProposalContext,
} from './nutrition-proposals';

/**
 * Contrôle d'un plan alimentaire daté proposé par le coach alimentaire : types de journée,
 * repas (ou journée type copiée) et notes sur une à deux semaines, en lien avec le calendrier
 * sportif. Le modèle propose ; ce module vérifie avec le moteur nutritionnel et le calendrier,
 * et calcule ce que la carte affiche. Rien n'est appliqué sans la décision de l'utilisateur.
 */
export const NUTRITION_PLAN_ALGORITHM = {
  id: 'coach.nutrition_plan_validation',
  version: '1.0.0',
} as const;

export const NUTRITION_PLAN_RULES = {
  /** Un plan commence aujourd'hui et couvre deux semaines au plus. */
  maxDaysAhead: 14,
  /** Une journée de 3 repas ou plus est une journée complète : plancher d'énergie. */
  fullDayMeals: 3,
  /** Au-delà de 3 jours, ou si des repas déjà prévus sont remplacés : confirmation explicite. */
  maxSimpleDays: 3,
  hardRpe: SUGGESTION_THRESHOLDS.hardRpe,
  longMin: SUGGESTION_THRESHOLDS.longMin,
} as const;

export interface PlanDayTypeInfo {
  id: string;
  name: string;
  category: DayCategory;
  carb_level: CarbLevel | null;
  is_default: boolean;
  energy_kcal: number | null;
}

export interface PlanSession {
  sport: SportType;
  title: string | null;
  durationMin: number | null;
  rpe: number | null;
  done: boolean;
}

export interface PlanTemplate {
  id: string;
  name: string;
  meals: { meal_slot: MealSlot; meal_label: string | null; items: ProposalLine[] }[];
}

export interface NutritionPlanContext extends ProposalContext {
  planDayTypes: readonly PlanDayTypeInfo[];
  /** Plan déjà enregistré par date. */
  existing: ReadonlyMap<
    string,
    { updated_at: string; day_type_id: string | null; item_ids: readonly string[] }
  >;
  /** Séances du calendrier par date (prévues non faites et réalisées). */
  sessions: ReadonlyMap<string, readonly PlanSession[]>;
  /** Journées types de l'utilisateur (kind = day). */
  templates: ReadonlyMap<string, PlanTemplate>;
}

const SPORT_SHORT: Record<SportType, string> = {
  running: 'Course',
  strength_training: 'Musculation',
  tennis: 'Tennis',
  cycling: 'Vélo',
  swimming: 'Natation',
  hiking: 'Randonnée',
  team_sports: 'Sport collectif',
  yoga_mobility: 'Mobilité',
  other: 'Autre sport',
};

const sessionLabel = (s: PlanSession) =>
  [
    s.title ?? SPORT_SHORT[s.sport],
    s.durationMin ? `${s.durationMin} min` : null,
    s.rpe ? `effort ${s.rpe}/10` : null,
  ]
    .filter(Boolean)
    .join(' · ');

const tag = (a: { id: string; version: string }) => `${a.id}@${a.version}`;

export function validateNutritionPlanProposal(
  input: NutritionPlanInput,
  ctx: NutritionPlanContext,
): ProposalCheck<NutritionPlanPayload> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const max = addDays(ctx.today, NUTRITION_PLAN_RULES.maxDaysAhead);
  const days: NutritionPlanDayPayload[] = [];
  const views: NutritionPlanDayView[] = [];
  let replacing = 0;
  const types = new Map(ctx.planDayTypes.map((t) => [t.id, t]));
  const fallback = ctx.planDayTypes.find((t) => t.is_default) ?? null;

  for (const d of [...input.days].sort((a, b) => a.date.localeCompare(b.date))) {
    if (d.date < ctx.today || d.date > max) {
      errors.push(`Un plan se propose du ${ctx.today} au ${max} (date ${d.date}).`);
      continue;
    }
    const existing = ctx.existing.get(d.date) ?? null;
    const sessions = ctx.sessions.get(d.date) ?? [];
    const counted = sessions.filter((s) => (s.durationMin ?? 0) > 0);
    const totalMin = counted.reduce((t, s) => t + (s.durationMin ?? 0), 0);
    const hard = counted.some((s) => (s.rpe ?? 0) >= NUTRITION_PLAN_RULES.hardRpe);

    // ---------- Type de journée ----------
    let chosen = null as PlanDayTypeInfo | null;
    if (d.day_type_id) {
      chosen = types.get(d.day_type_id) ?? null;
      if (!chosen) {
        errors.push(
          `Type de journée inconnu le ${d.date} : utilise un id de get_nutrition_library.`,
        );
        continue;
      }
    }
    const previous = existing?.day_type_id ? (types.get(existing.day_type_id) ?? null) : null;
    const effective = chosen ?? previous ?? fallback;
    if (chosen?.carb_level === 'low' && (hard || totalMin >= NUTRITION_PLAN_RULES.longMin)) {
      errors.push(
        `Le ${d.date} a une séance intense ou longue : pas de journée « ${chosen.name} » (glucides bas) ce jour-là.`,
      );
    }
    if (chosen?.category === 'rest' && counted.length) {
      warnings.push(
        `Le ${d.date} est une journée « ${chosen.name} » alors qu’une séance est prévue.`,
      );
    }
    const suggestion = ctx.planDayTypes.length
      ? suggestDayType(sessions, ctx.planDayTypes).value
      : null;
    const suggestedName = suggestion?.dayTypeId
      ? (types.get(suggestion.dayTypeId)?.name ?? null)
      : null;

    // ---------- Repas ----------
    let meals = d.meals;
    let template: PlanTemplate | null = null;
    if (d.template_id) {
      template = ctx.templates.get(d.template_id) ?? null;
      if (!template) {
        errors.push(`Journée type inconnue le ${d.date} : utilise un id de get_nutrition_library.`);
        continue;
      }
      meals = template.meals;
    }
    const mealViews: NutritionPlanDayView['meals'] = [];
    const all: ProposalLine[] = [];
    for (const m of meals) {
      const r = computeProposalLines(m.items, ctx);
      errors.push(...r.errors);
      warnings.push(...r.warnings);
      mealViews.push({
        meal_slot: m.meal_slot,
        meal_label: m.meal_label,
        totals: r.totals,
        lines: r.lines,
      });
      all.push(...m.items);
    }
    const day = all.length ? computeProposalLines(all, ctx) : null;
    const replaced = d.replace_meals ? (existing?.item_ids.length ?? 0) : 0;
    replacing += replaced;
    // Plancher d'énergie : seulement quand le jour proposé est une journée complète.
    const fullDay =
      meals.length >= NUTRITION_PLAN_RULES.fullDayMeals &&
      (d.replace_meals || (existing?.item_ids.length ?? 0) === 0);
    if (
      fullDay &&
      day?.totals.energy_kcal != null &&
      day.totals.energy_kcal < PROPOSAL_RULES.minDayEnergyKcal
    ) {
      errors.push(
        `Le ${d.date} apporte ${day.totals.energy_kcal} kcal : sous ${PROPOSAL_RULES.minDayEnergyKcal} kcal, le coach ne propose pas de journée.`,
      );
    }
    if (replaced) {
      warnings.push(`Le ${d.date}, ${replaced} aliment(s) déjà prévu(s) seront remplacés.`);
    }

    days.push({
      date: d.date,
      day_type_id: chosen?.id ?? null,
      template_id: template?.id ?? null,
      notes: d.notes,
      replace_meals: d.replace_meals,
      meals: meals.map((m) => ({
        meal_slot: m.meal_slot,
        meal_label: m.meal_label,
        items: m.items.map((l) => ({
          food_item_id: l.food_item_id,
          recipe_id: l.recipe_id,
          grams: l.grams,
        })),
      })),
      base_updated_at: existing?.updated_at ?? null,
      base_item_ids: [...(existing?.item_ids ?? [])].sort(),
    });
    views.push({
      date: d.date,
      day_type: effective
        ? {
            name: effective.name,
            changed: !!chosen && chosen.id !== (previous?.id ?? null),
            previous: chosen && previous && chosen.id !== previous.id ? previous.name : null,
          }
        : null,
      suggested_day_type: suggestedName,
      sessions: sessions.filter((s) => !s.done).map(sessionLabel),
      template_name: template?.name ?? null,
      meals: mealViews,
      totals: day?.totals ?? null,
      target_kcal: effective?.energy_kcal ?? null,
      replaced_items: replaced,
      notes: d.notes,
    });
  }

  const uniqueErrors = [...new Set(errors)];
  if (uniqueErrors.length) return { ok: false, errors: uniqueErrors };

  const checks = [
    'Valeurs des repas calculées par le moteur nutritionnel.',
    'Types de journée comparés aux séances du calendrier (pas de glucides bas un jour de séance intense ou longue).',
    `Une journée complète reste au-dessus de ${PROPOSAL_RULES.minDayEnergyKcal} kcal.`,
  ];
  if (ctx.safety.allergies.length)
    checks.push('Allergies et intolérances déclarées vérifiées (relis l’étiquette).');
  if (ctx.safety.excludedFoods.length) checks.push('Aliments exclus vérifiés.');
  if (ctx.safety.diet && ctx.safety.diet !== 'omnivore') checks.push('Régime alimentaire vérifié.');
  checks.push('Un plan modifié depuis la proposition n’est pas écrasé.');

  const validationLevel: ValidationLevel =
    days.length > NUTRITION_PLAN_RULES.maxSimpleDays || replacing > 0
      ? 'confirm_explicit'
      : 'confirm';
  return {
    ok: true,
    payload: { days },
    computed: { plan: { days: views }, checks, warnings: [...new Set(warnings)] },
    validationLevel,
    algorithms: [
      tag(NUTRITION_PLAN_ALGORITHM),
      algorithmTag(PORTION_ALGORITHM),
      algorithmTag(DAY_TYPE_SUGGESTION_ALGORITHM),
      tag(FOOD_SAFETY_ALGORITHM),
    ],
  };
}
