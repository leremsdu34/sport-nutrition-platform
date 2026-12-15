import type { DayTypeRow, FoodItemRow } from '@tandem/api-client';
import {
  bodyCompositionSummary,
  GOAL_PROGRESS_ALGORITHM,
  WEIGHT_TREND_ALGORITHM,
  COMPOSITION_ALGORITHM,
} from '@tandem/body-composition-engine';
import {
  computeProposalLines,
  trainingStatus,
  validateDayTemplateProposal,
  validateMealProposal,
  validateMemoryProposal,
  validateNutritionPlanProposal,
  validateTargetChange,
  type CatalogFood,
  type PlanSession,
  type PlanTemplate,
  type ProposalCheck,
  type ProposalContext,
} from '@tandem/coach-coordination';
import {
  addDays as addDaysIso,
  CHECKIN_SCALE_MAX,
  CHECKIN_SCALE_MIN,
  COACH_TOOL_LABELS,
  ageOn,
  formatHoursMinutes,
  type SportType,
  type LoadSensitivity,
  type ProposalComputed,
  type ProposalKind,
  type MealSlot,
  type ProposalLine,
  type ValidationLevel,
} from '@tandem/domain';
import {
  ACTIVITY_PAL,
  dailyExpenditure,
  estimateBmr,
  NEEDS_ALGORITHM,
} from '@tandem/nutrition-engine';
import {
  algorithmTag,
  DAY_TOTALS_ALGORITHM,
  dayTotals,
  entryNutrients,
  MEAL_SPLIT_SLOTS,
  mealKey,
  mealScoreDetail,
  mealSplitOf,
  mealTargets,
  nutritionReview,
  progressAgainstTargets,
  remainingMealTargets,
  sumNutrients,
  REVIEW_ALGORITHM,
  suggestDayType,
  totalsByMeal,
  type MealSplitSlot,
  type NutrientTotals,
  type ReviewDayInput,
} from '@tandem/nutrition-engine';
import {
  LOAD_METRICS_ALGORITHM,
  mergeMetricsByDay,
  READINESS_ALGORITHM,
} from '@tandem/recovery-engine';
import { coachToolInputSchemas, type CoachToolInput, type CoachToolName } from '@tandem/validation';
import {
  asFood,
  dayTypeFor,
  dayTypeInfo,
  recipeCatalog,
  safetyProfile,
  sessionsOf,
  targetsOf,
  type CoachData,
} from './data';

/** Durée lisible pour le coach : « 1 h 03 », « 45 min » (jamais « 63 min »). */
const hm = (m: number | null) => (m == null ? null : formatHoursMinutes(m));

/**
 * Exécution des outils du coach. Chaque résultat est un JSON compact dont les chiffres sortent
 * des moteurs (ou de la base pour les valeurs saisies) : c'est la seule source de chiffres du
 * modèle, et l'ensemble de référence du contrôle des chiffres de la réponse.
 */
export interface NewProposal {
  kind: ProposalKind;
  title: string;
  rationale: string;
  payload: unknown;
  computed: ProposalComputed;
  validationLevel: ValidationLevel;
  algorithms: string[];
}

export interface ToolboxOptions {
  data: CoachData;
  /** Date locale de l'utilisateur (AAAA-MM-JJ). */
  today: string;
  /** Heure locale de l'utilisateur (HH:MM), pour situer le prochain repas. */
  localTime?: string | null;
  /**
   * Journée dont parle l'utilisateur (écran Nutrition, peut être un jour passé) : jour lu par
   * défaut par get_meal_analysis. Aujourd'hui si absente.
   */
  focusDate?: string | null;
  /** Enregistre une proposition (serveur) et renvoie son identifiant. */
  saveProposal(p: NewProposal): Promise<string>;
}

export interface ToolOutcome {
  /** Contenu du tool_result (JSON ou message d'erreur). */
  content: string;
  isError: boolean;
  proposal?: { id: string; kind: ProposalKind };
}

/** Heure locale (HH:MM) d'un horodatage, dans le fuseau de l'activité (Paris par défaut). */
export function clockTime(iso: string | null | undefined, timeZone?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const fmt = (tz: string) =>
    new Intl.DateTimeFormat('fr-FR', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(d);
  try {
    return fmt(timeZone || 'Europe/Paris');
  } catch {
    return fmt('Europe/Paris');
  }
}

const r0 = (v: number | null | undefined) => (v === null || v === undefined ? null : Math.round(v));
const r1 = (v: number | null | undefined) =>
  v === null || v === undefined ? null : Math.round(v * 10) / 10;

function totalsJson(t: NutrientTotals) {
  return {
    energy_kcal: r0(t.energy_kcal),
    protein_g: r1(t.protein_g),
    carbs_g: r1(t.carbs_g),
    fat_g: r1(t.fat_g),
    fiber_g: r1(t.fiber_g),
    sugars_g: r1(t.sugars_g),
    ...(t.incomplete.length ? { incomplete: t.incomplete } : {}),
  };
}

function per100(f: FoodItemRow) {
  return {
    energy_kcal: r0(f.energy_kcal),
    protein_g: r1(f.protein_g),
    carbs_g: r1(f.carbs_g),
    fat_g: r1(f.fat_g),
    fiber_g: r1(f.fiber_g),
  };
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 62; d = addDays(d, 1)) out.push(d);
  return out;
}

const r2 = (v: number | null | undefined) =>
  v === null || v === undefined ? null : Math.round(v * 100) / 100;
const tagOf = (a: { id: string; version: string }) => `${a.id}@${a.version}`;

/** Historique lu pour le poids (tendance, rythme, projection) et pour l'état du jour. */
const BODY_HISTORY_DAYS = 180;
const BODY_PERIOD_DAYS = 28;
const RECOVERY_WINDOW_DAYS = 90;

const planLine = (i: { food_item_id: string | null; recipe_id: string | null; grams: number }) => ({
  food_item_id: i.food_item_id,
  recipe_id: i.recipe_id,
  grams: Number(i.grams),
});

const targetsJson = (t: DayTypeRow) => ({
  energy_kcal: t.energy_kcal,
  protein_g: t.protein_g,
  carbs_g: t.carbs_g,
  fat_g: t.fat_g,
  fiber_g: t.fiber_g,
  water_ml: t.water_ml,
});

/** Heure après laquelle un repas pas encore noté est considéré comme passé. */
const MEAL_SLOT_END: Record<string, string> = {
  breakfast: '10:30',
  lunch: '14:30',
  snack: '18:00',
  dinner: '23:59',
};
/** Nom du repas à employer dans la réponse (« déjeuner » = repas de midi, jamais le matin). */
const MEAL_NAMES: Record<string, string> = {
  breakfast: 'petit-déjeuner',
  lunch: 'déjeuner',
  snack: 'goûter',
  dinner: 'dîner',
  pre_workout: 'collation avant l’effort',
  post_workout: 'collation après l’effort',
};
const mealName = (slot: string, label: string | null) =>
  slot === 'custom' ? (label ?? 'autre prise') : (MEAL_NAMES[slot] ?? slot);

/** Repères de composition des repas selon le niveau de glucides du type de journée. */
const CARB_RULES: Record<string, string> = {
  low: 'Jour bas en glucides : base du repas = protéines (viande, poisson, œufs, laitages) et légumes, plus une source de bonnes graisses ; féculents (riz, pâtes, pain, flocons, pommes de terre) en petite portion, à garder pour le repas qui précède ou suit une séance s’il y en a une. Respecte la cible de glucides du repas.',
  moderate:
    'Jour modéré en glucides : une portion moyenne de féculents à chaque repas principal, la plus grosse autour de la séance ; protéines à chaque repas.',
  high: 'Jour riche en glucides (séance longue ou intense) : féculents à chaque repas, portion la plus grosse au repas avant la séance et à celui qui suit ; lipides plus bas pour laisser la place aux glucides ; protéines à chaque repas.',
};

/** Aliments habituels : saisies des N derniers jours, les plus fréquents. */
const USUAL_FOODS_DAYS = 21;
const USUAL_FOODS_MAX = 15;

const progressJson = (p: ReturnType<typeof progressAgainstTargets>) =>
  p
    .filter((x) => x.target !== null)
    .map((x) => ({
      key: x.key,
      consumed: r1(x.consumed),
      target: x.target,
      remaining: r1(x.remaining),
      ratio_pct: x.ratio === null ? null : Math.round(x.ratio * 100),
    }));

const median = (xs: readonly number[]) => {
  const v = [...xs].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? (v[m] as number) : ((v[m - 1] as number) + (v[m] as number)) / 2;
};

export function createToolbox(opts: ToolboxOptions) {
  const { data, today } = opts;
  const memo = new Map<string, Promise<unknown>>();
  const once = <T>(key: string, f: () => Promise<T>): Promise<T> => {
    if (!memo.has(key)) memo.set(key, f());
    return memo.get(key) as Promise<T>;
  };
  const profile = () => once('profile', () => data.profile());
  const constraints = () => once('constraints', () => data.constraints());
  const dayTypes = () => once('dayTypes', () => data.dayTypes());
  const memory = () => once('memory', () => data.memory());
  /** Dernier poids pesé (180 jours), lu une fois par tour. */
  const latestWeight = () =>
    once('latestWeight', async () => {
      const from = addDaysIso(today, -BODY_HISTORY_DAYS);
      const rows = await data.bodyMeasurements(`${from}T00:00:00Z`);
      const last = [...rows].reverse().find((r) => r.weight_kg !== null);
      return last ? { kg: Number(last.weight_kg), date: last.measured_at.slice(0, 10) } : null;
    });
  /**
   * Besoins estimés par le moteur (nutrition.needs, même calcul que « Estimer mes besoins ») et
   * objectifs en g/kg, pour que le coach les cite sans calcul de tête (demande de Remi du
   * 15/12/2026). Niveau d'activité hors sport : « léger » par défaut, comme le calculateur.
   */
  const energyNeeds = async (
    sessions: readonly { sport: string; durationMin: number | null }[],
    targets: { protein_g: number | null; carbs_g: number | null; fat_g: number | null } | null,
    consumedProteinG: number | null,
  ) => {
    const p = await profile();
    if (!p.healthConsent)
      return { available: false, reason: 'Consentement santé non donné : poids inconnu du coach.' };
    const w = await latestWeight();
    if (!w) return { available: false, reason: 'Aucune pesée sur les 180 derniers jours.' };
    const perKg = (g: number | null | undefined) =>
      g === null || g === undefined ? null : r1(g / w.kg);
    const heightCm = p.profile.height_m ? Math.round(Number(p.profile.height_m) * 100) : null;
    const age = p.profile.birth_date ? ageOn(p.profile.birth_date, today) : null;
    let needs: Record<string, unknown> = {
      available: false,
      reason: 'Taille ou date de naissance manquante dans le profil.',
    };
    if (heightCm && age !== null) {
      try {
        const bmr = estimateBmr('mifflin_st_jeor', {
          weightKg: w.kg,
          heightCm,
          age,
          sex: p.profile.biological_sex ?? null,
        });
        const exp = dailyExpenditure(
          bmr.kcal,
          'light',
          sessions
            .filter((s) => (s.durationMin ?? 0) > 0)
            .map((s) => ({ sport: s.sport as SportType, durationMin: s.durationMin as number })),
          w.kg,
        );
        needs = {
          available: true,
          bmr_kcal: exp.bmrKcal,
          activity_level_assumed: 'léger (hors sport)',
          activity_factor: ACTIVITY_PAL.light,
          base_kcal: exp.baseKcal,
          sessions_kcal: exp.activityKcal,
          total_kcal: exp.totalKcal,
          method: 'Mifflin-St Jeor',
          warnings: bmr.warnings.map((x) => x.message),
          note: 'Estimations (±10 à 15 %), pas des mesures ; les kcal de la montre non plus.',
        };
      } catch {
        needs = { available: false, reason: 'Valeurs du profil hors des plages prises en charge.' };
      }
    }
    return {
      weight_kg: r1(w.kg),
      weighed_on: w.date,
      estimated_needs: needs,
      targets_per_kg: targets && {
        protein_g_per_kg: perKg(targets.protein_g),
        carbs_g_per_kg: perKg(targets.carbs_g),
        fat_g_per_kg: perKg(targets.fat_g),
      },
      consumed_protein_g_per_kg: perKg(consumedProteinG),
      algorithm: algorithmTag(NEEDS_ALGORITHM),
    };
  };
  const recipes = () =>
    once('recipes', async () => {
      const list = await data.recipes();
      const foods = await data.foods([
        ...new Set(list.flatMap((r) => r.ingredients.map((i) => i.food_item_id))),
      ]);
      return recipeCatalog(list, new Map(foods.map((f) => [f.id, f])));
    });
  /** Aliments vus pendant le tour (recherche ou lecture) : ceux que Claude peut proposer. */
  const seenFoods = new Map<string, FoodItemRow>();

  async function proposalContext(
    lines: readonly ProposalLine[],
    date?: string,
  ): Promise<ProposalContext> {
    const missing = lines
      .map((l) => l.food_item_id)
      .filter((id): id is string => !!id && !seenFoods.has(id));
    if (missing.length) for (const f of await data.foods(missing)) seenFoods.set(f.id, f);
    const [p, c, types, book] = await Promise.all([
      profile(),
      constraints(),
      dayTypes(),
      recipes(),
    ]);
    let dayTargets = null;
    if (date) {
      const plan = await data.plan(date, date);
      dayTargets = targetsOf(dayTypeFor(plan[0]?.day.day_type_id, types).type);
    }
    const foods = new Map<string, CatalogFood>();
    for (const l of lines) {
      const f = l.food_item_id ? seenFoods.get(l.food_item_id) : undefined;
      if (f) foods.set(f.id, { food: asFood(f), source: f.source_code });
    }
    return {
      today,
      foods,
      recipes: book,
      safety: safetyProfile(p, c),
      dayTypes: types.map(dayTypeInfo),
      dayTargets,
    };
  }

  async function finishProposal<P>(
    kind: ProposalKind,
    meta: { title: string; rationale: string },
    check: ProposalCheck<P>,
  ): Promise<ToolOutcome> {
    if (!check.ok) {
      return {
        isError: true,
        content: `Proposition refusée par le contrôle : ${check.errors.join(' ')}`,
      };
    }
    const id = await opts.saveProposal({
      kind,
      title: meta.title,
      rationale: meta.rationale,
      payload: check.payload,
      computed: check.computed,
      validationLevel: check.validationLevel,
      algorithms: check.algorithms,
    });
    return {
      isError: false,
      proposal: { id, kind },
      content: JSON.stringify({
        proposal_id: id,
        status: 'pending',
        validation: check.validationLevel,
        note: 'Carte affichée à l’utilisateur, qui valide ou refuse. Valeurs recalculées par le moteur :',
        totals: check.computed.totals ?? null,
        meals:
          check.computed.meals?.map((m) => ({ meal_slot: m.meal_slot, totals: m.totals })) ??
          undefined,
        plan: check.computed.plan?.days.map((d) => ({
          date: d.date,
          day_type: d.day_type?.name ?? null,
          totals: d.totals,
          target_kcal: d.target_kcal,
        })),
        before: check.computed.before,
        after: check.computed.after,
        warnings: check.computed.warnings,
      }),
    };
  }

  const handlers: {
    [N in CoachToolName]: (input: CoachToolInput<N>) => Promise<ToolOutcome | unknown>;
  } = {
    async get_user_profile() {
      const [p, c] = await Promise.all([profile(), constraints()]);
      const safety = safetyProfile(p, c);
      return {
        display_name: p.profile.display_name,
        sex: p.profile.biological_sex,
        birth_date: p.profile.birth_date,
        sport_level: p.profile.sport_level,
        level_description: p.training.level_description ?? null,
        goals: p.goals.map((g) => g.goal_type),
        sports: p.sports.map((s) => ({
          sport: s.sport,
          level: s.level,
          sessions_per_week: s.sessions_per_week,
          usual_duration_min: s.usual_duration_min,
        })),
        nutrition: {
          diet: p.nutrition.diet,
          meals_per_day: p.nutrition.meals_per_day,
          meal_times: p.nutrition.meal_times,
          cooking_time_min: p.nutrition.cooking_time_min,
          budget: p.nutrition.budget,
          habits: p.nutrition.habits,
          liked_foods: p.nutrition.liked_foods,
          excluded_foods: p.nutrition.excluded_foods,
          focus: p.nutrition.nutrition_focus,
        },
        allergies_and_intolerances: p.healthConsent
          ? safety.allergies.map((a) => a.allergen ?? a.label)
          : 'inconnues : consentement santé non donné (rappelle de vérifier les étiquettes)',
        schedule_constraints: c
          .filter((x) => x.is_active && x.category === 'schedule')
          .map((x) => x.label),
      };
    },
    async get_coach_memory() {
      const items = await memory();
      return {
        items: items.map((m) => ({
          id: m.id,
          category: m.category,
          content: m.content,
          source: m.source,
        })),
      };
    },
    async get_nutrition_library() {
      const [types, book, templates] = await Promise.all([dayTypes(), recipes(), data.templates()]);
      return {
        day_types: types.map((t) => ({
          id: t.id,
          name: t.name,
          category: t.category,
          carb_level: t.carb_level,
          is_default: t.is_default,
          origin: t.origin,
          targets: targetsJson(t),
        })),
        recipes: [...book.values()].map((r) => ({
          id: r.id,
          name: r.name,
          servings: r.servings,
          serving_g: r.nutrition.servingWeightG,
          per_serving: totalsJson(r.nutrition.perServing),
          ...(r.missing ? { missing_ingredients: r.missing } : {}),
        })),
        templates: templates.map((t) => ({
          id: t.template.id,
          name: t.template.name,
          kind: t.template.kind,
          category: t.template.category,
          meal_slot: t.template.meal_slot,
          lines: t.items.length,
        })),
      };
    },
    async get_training_schedule({ from, to }) {
      const [acts, planned] = await Promise.all([
        data.activities(from, to),
        data.planned(from, to),
      ]);
      return {
        done: acts.map((a) => ({
          date: a.local_date,
          sport: a.sport,
          title: a.title,
          duration: formatHoursMinutes(a.duration_s / 60),
          distance_km: a.distance_m === null ? null : Math.round(a.distance_m / 100) / 10,
          rpe: a.rpe,
          energy_kcal: a.energy_kcal,
          energy_quality: a.energy_quality,
        })),
        planned: planned
          .filter((p) => p.status === 'planned')
          .map((p) => ({
            date: p.scheduled_on,
            sport: p.sport,
            title: p.title,
            duration: hm(p.planned_duration_min),
            target_rpe: p.target_rpe,
            start_time: p.start_time,
          })),
      };
    },
    async get_nutrition_targets({ date }) {
      const [types, plan, entries, acts, planned] = await Promise.all([
        dayTypes(),
        data.plan(date, date),
        data.entries(date, date),
        data.activities(date, date),
        data.planned(date, date),
      ]);
      const { type, fromPlan } = dayTypeFor(plan[0]?.day.day_type_id, types);
      const totals = dayTotals(entries);
      const sessions = sessionsOf(planned, acts);
      const suggestion = types.length ? suggestDayType(sessions, types).value : null;
      const body = await energyNeeds(sessions, targetsOf(type), totals.protein_g);
      return {
        date,
        day_type: type
          ? { id: type.id, name: type.name, category: type.category, from_plan: fromPlan }
          : null,
        targets: type ? targetsJson(type) : null,
        logged_entries: entries.length,
        consumed: totalsJson(totals),
        progress: progressAgainstTargets(totals, targetsOf(type)).map((p) => ({
          key: p.key,
          consumed: r1(p.consumed),
          target: p.target,
          remaining: r1(p.remaining),
          ratio_pct: p.ratio === null ? null : Math.round(p.ratio * 100),
          incomplete: p.incomplete,
        })),
        suggested_day_type: suggestion
          ? {
              id: suggestion.dayTypeId,
              category: suggestion.category,
              carb_level: suggestion.carbLevel,
              reasons: suggestion.reasons,
            }
          : null,
        planned_meals: (plan[0]?.items ?? []).map((i) => ({
          meal_slot: i.meal_slot,
          grams: i.grams,
        })),
        body_and_needs: body,
        algorithm: algorithmTag(DAY_TOTALS_ALGORITHM),
      };
    },
    async get_meal_analysis(input: { date?: string | null | undefined }) {
      const date = input.date ?? opts.focusDate ?? today;
      if (date > today)
        return {
          isError: true,
          content: 'Date à venir : lis get_nutrition_plan pour les jours qui viennent.',
        } satisfies ToolOutcome;
      // Jour passé : journée complète, pas de « prochain repas ».
      const past = date < today;
      const [types, plans, entries, acts, planned, recent] = await Promise.all([
        dayTypes(),
        data.plan(date, addDays(date, 2)),
        data.entries(date, date),
        data.activities(date, addDays(date, 2)),
        data.planned(date, addDays(date, 2)),
        data.entries(addDays(date, -USUAL_FOODS_DAYS), addDays(date, -1)),
      ]);
      const planOf = (d: string) => plans.find((p) => p.day.local_date === d);
      const todayPlan = planOf(date);
      const { type, fromPlan } = dayTypeFor(todayPlan?.day.day_type_id, types);
      const targets = targetsOf(type);
      const split = mealSplitOf(type?.meal_split);
      const dayConsumed = dayTotals(entries);
      const planItems = todayPlan?.items ?? [];
      const ctx = await proposalContext(planItems.map(planLine));

      // Repas : ceux de la répartition, plus toute prise notée ou prévue.
      const keys = new Map<string, { slot: MealSlot; label: string | null }>();
      for (const s of MEAL_SPLIT_SLOTS) keys.set(mealKey(s, null), { slot: s, label: null });
      for (const x of [...entries, ...planItems])
        keys.set(mealKey(x.meal_slot, x.meal_label), {
          slot: x.meal_slot,
          label: x.meal_slot === 'custom' ? (x.meal_label ?? null) : null,
        });
      const order = [
        'breakfast',
        'pre_workout',
        'lunch',
        'snack',
        'post_workout',
        'dinner',
        'custom',
      ];
      const meals = [...keys.entries()].sort(
        ([, a], [, b]) => order.indexOf(a.slot) - order.indexOf(b.slot),
      );

      // Dernier repas noté (saisie la plus récente) et repas encore à venir.
      const last = [...entries].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      const lastIdx = last ? MEAL_SPLIT_SLOTS.indexOf(last.meal_slot as never) : -1;
      const loggedSlots = new Set(entries.map((e) => e.meal_slot));
      const time = past ? null : (opts.localTime ?? null);
      let upcoming: MealSlot[] = past
        ? []
        : MEAL_SPLIT_SLOTS.filter((s, i) => !loggedSlots.has(s) && i > lastIdx);
      if (time) {
        const notPassed = upcoming.filter((s) => (MEAL_SLOT_END[s] ?? '23:59') > time);
        upcoming = notPassed.length ? notPassed : upcoming.slice(-1);
      }
      const nextSlot = upcoming[0] ?? null;

      const mealsJson = meals.map(([key, m]) => {
        const items = entries.filter((e) => mealKey(e.meal_slot, e.meal_label) === key);
        const totals = sumNutrients(items.map(entryNutrients));
        const mt = mealTargets(targets, split, m.slot);
        const progress = mt ? progressAgainstTargets(totals, mt) : null;
        const detail = progress ? mealScoreDetail(progress, items.length > 0) : null;
        const planned = planItems.filter((i) => mealKey(i.meal_slot, i.meal_label) === key);
        const pr = planned.length ? computeProposalLines(planned.map(planLine), ctx) : null;
        return {
          meal_slot: m.slot,
          meal_label: m.label,
          meal_name: mealName(m.slot, m.label),
          status: items.length ? 'logged' : planned.length ? 'planned_not_logged' : 'empty',
          share_pct: (MEAL_SPLIT_SLOTS as readonly string[]).includes(m.slot)
            ? split[m.slot as (typeof MEAL_SPLIT_SLOTS)[number]]
            : null,
          meal_targets: mt,
          logged: items.length
            ? {
                items: items.map((e) => ({
                  name: e.name,
                  food_item_id: e.food_item_id,
                  recipe_id: e.recipe_id,
                  grams: r0(e.grams),
                  energy_kcal: r0(e.energy_kcal),
                  protein_g: r1(e.protein_g),
                  carbs_g: r1(e.carbs_g),
                  fat_g: r1(e.fat_g),
                  fiber_g: r1(e.fiber_g),
                })),
                totals: totalsJson(totals),
              }
            : null,
          vs_meal_target: progress && items.length ? progressJson(progress) : null,
          score: detail
            ? {
                level: detail.score,
                energy_gap_pct: Math.round(detail.energyGap * 100),
                protein_shortfall_pct:
                  detail.proteinShortfall === null
                    ? null
                    : Math.round(detail.proteinShortfall * 100),
              }
            : null,
          plan: pr
            ? {
                items: pr.lines.map((l) => ({
                  name: l.name,
                  food_item_id: l.food_item_id,
                  recipe_id: l.recipe_id,
                  grams: l.grams,
                  energy_kcal: r0(l.energy_kcal),
                  protein_g: r1(l.protein_g),
                })),
                totals: pr.totals,
                logged_from_plan: items.some((e) => planned.some((p) => p.id === e.plan_item_id)),
              }
            : null,
        };
      });

      const nextPlanned = nextSlot
        ? (mealsJson.find((m) => m.meal_slot === nextSlot && m.meal_label === null)?.plan ?? null)
        : null;

      // Aliments habituels (21 jours) : identifiants réutilisables dans les propositions.
      const counts = new Map<string, number[]>();
      for (const e of recent)
        if (e.food_item_id)
          counts.set(e.food_item_id, [...(counts.get(e.food_item_id) ?? []), Number(e.grams)]);
      const topIds = [...counts.entries()]
        .sort((a, b) => b[1].length - a[1].length)
        .slice(0, USUAL_FOODS_MAX)
        .map(([id]) => id);
      const usual = topIds.length ? await data.foods(topIds) : [];
      for (const f of usual) seenFoods.set(f.id, f);
      const byId = new Map(usual.map((f) => [f.id, f]));

      const sessions = (d: string) => {
        const dayPlanned = planned.filter((p) => p.scheduled_on === d);
        const dayActs = acts.filter((a) => a.local_date === d);
        const doneIds = new Set(dayActs.map((a) => a.planned_session_id).filter(Boolean));
        return [
          ...dayActs.map((a) => ({
            sport: a.sport,
            title: a.title ?? null,
            session_type: a.running_type ?? a.tennis_type ?? null,
            duration: formatHoursMinutes(a.duration_s / 60),
            rpe: a.rpe,
            done: true,
            start_time: clockTime(a.started_at, a.timezone),
          })),
          ...dayPlanned
            .filter((p) => p.status === 'planned' && !doneIds.has(p.id))
            .map((p) => ({
              sport: p.sport,
              title: p.title ?? null,
              session_type: p.running_type ?? p.strength_format ?? p.tennis_type ?? null,
              duration: hm(p.planned_duration_min),
              rpe: p.target_rpe,
              done: false,
              start_time: p.start_time ? p.start_time.slice(0, 5) : null,
            })),
        ];
      };
      // Stratégie du plan : carb cycling dès que les types de journée ont plusieurs niveaux.
      const levels = new Set(types.map((t) => t.carb_level).filter(Boolean));
      // Type conseillé par le moteur d'après les séances du jour (peut différer du type posé).
      const suggestion = types.length
        ? suggestDayType(
            sessionsOf(
              planned.filter((p) => p.scheduled_on === date),
              acts.filter((a) => a.local_date === date),
            ),
            types,
          ).value
        : null;
      const suggestedType = suggestion
        ? (types.find((t) => t.id === suggestion.dayTypeId) ?? null)
        : null;
      const comingDays = [1, 2].map((n) => {
        const d = addDays(date, n);
        const t = dayTypeFor(planOf(d)?.day.day_type_id, types).type;
        return {
          date: d,
          day_type: t ? { name: t.name, carb_level: t.carb_level } : null,
          sessions: sessions(d),
        };
      });

      return {
        date,
        local_time: time,
        day_type: type
          ? {
              name: type.name,
              category: type.category,
              carb_level: type.carb_level,
              from_plan: fromPlan,
              targets: targetsJson(type),
            }
          : null,
        nutrition_strategy: {
          kind: levels.size >= 2 ? 'carb_cycling' : 'fixed',
          note:
            levels.size >= 2
              ? 'Carb cycling : les glucides suivent le type de journée (bas, modéré, haut) selon les séances ; les protéines restent stables.'
              : 'Mêmes repères chaque jour : seuls les objectifs du type de journée comptent.',
          day_types: types.map((t) => ({
            name: t.name,
            category: t.category,
            carb_level: t.carb_level,
            energy_kcal: t.energy_kcal,
            carbs_g: t.carbs_g,
            protein_g: t.protein_g,
            fat_g: t.fat_g,
            today: t.id === type?.id,
          })),
          today_rules: type ? (CARB_RULES[type.carb_level ?? ''] ?? null) : null,
          suggested_day_type: suggestion
            ? {
                name: suggestedType?.name ?? null,
                carb_level: suggestion.carbLevel,
                reasons: suggestion.reasons,
                differs_from_today: !!type && suggestion.dayTypeId !== type.id,
              }
            : null,
          coming_days: comingDays,
        },
        sessions_today: sessions(date),
        sessions_tomorrow: comingDays[0]?.sessions ?? [],
        day: {
          consumed: totalsJson(dayConsumed),
          progress: progressJson(progressAgainstTargets(dayConsumed, targets)),
        },
        last_logged_meal: last
          ? {
              meal_slot: last.meal_slot,
              meal_label: last.meal_label,
              meal_name: mealName(last.meal_slot, last.meal_label),
              logged_at: last.created_at,
            }
          : null,
        meals: mealsJson,
        next_meal: nextSlot
          ? {
              meal_slot: nextSlot,
              meal_name: mealName(nextSlot, null),
              targets: remainingMealTargets(targets, dayConsumed, split, upcoming, nextSlot),
              targets_note: split.macros?.[nextSlot as MealSplitSlot]
                ? 'Objectifs fixés par l’utilisateur pour ce repas (grammes de protéines, glucides, lipides) : ils priment.'
                : 'Reste de l’objectif du jour partagé entre les repas encore à venir, au prorata de leur part.',
              plan: nextPlanned,
            }
          : null,
        upcoming_meals: upcoming.map((s) => ({
          meal_slot: s,
          meal_name: mealName(s, null),
          targets: remainingMealTargets(targets, dayConsumed, split, upcoming, s),
        })),
        usual_foods: topIds.flatMap((id) => {
          const f = byId.get(id);
          if (!f) return [];
          return [
            {
              food_item_id: f.id,
              name: f.name,
              brand: f.brand,
              times_logged: counts.get(id)?.length ?? 0,
              usual_grams: r0(median(counts.get(id) ?? [])),
              per_100g: per100(f),
            },
          ];
        }),
        algorithms: [algorithmTag(DAY_TOTALS_ALGORITHM), 'coach.meal_analysis@1.2.0'],
      };
    },
    async get_food_diary({ from, to }) {
      const entries = await data.entries(from, to);
      return {
        days: datesBetween(from, to).map((date) => {
          const day = entries.filter((e) => e.local_date === date);
          return {
            date,
            logged: day.length > 0,
            totals: day.length ? totalsJson(dayTotals(day)) : null,
            meals: totalsByMeal(day).map((m) => ({
              meal_slot: m.slot,
              label: m.label,
              totals: totalsJson(m.totals),
              items: day
                .filter(
                  (e) => e.meal_slot === m.slot && (e.meal_label ?? null) === (m.label ?? null),
                )
                .map((e) => ({
                  name: e.name,
                  grams: r0(e.grams),
                  energy_kcal: r0(e.energy_kcal),
                  protein_g: r1(e.protein_g),
                })),
            })),
          };
        }),
        algorithm: algorithmTag(DAY_TOTALS_ALGORITHM),
      };
    },
    async get_body_composition() {
      const p = await profile();
      if (!p.healthConsent)
        return {
          available: false,
          reason:
            'Consentement santé non donné : poids et mensurations ne sont pas visibles par le coach. L’utilisateur peut l’activer dans Profil > Confidentialité.',
        };
      const from = addDaysIso(today, -BODY_HISTORY_DAYS);
      const [measurements, goal] = await Promise.all([
        data.bodyMeasurements(`${from}T00:00:00Z`),
        data.bodyGoal(),
      ]);
      const goals = [...p.goals].sort((a, b) => a.priority - b.priority).map((g) => g.goal_type);
      const target = goal
        ? {
            weight_kg: goal.target_weight_kg,
            body_fat_pct: goal.target_body_fat_pct,
            waist_cm: goal.target_waist_cm,
            date: goal.target_date,
          }
        : null;
      if (!measurements.length)
        return {
          available: false,
          reason: 'Aucune pesée ni mensuration sur les 180 derniers jours.',
          goals,
          target,
        };
      const res = bodyCompositionSummary({
        measurements,
        timeZone: p.profile.timezone,
        asOf: today,
        goals,
        target: target && {
          weightKg: target.weight_kg,
          bodyFatPct: target.body_fat_pct,
          waistCm: target.waist_cm,
          date: target.date,
        },
        periodDays: BODY_PERIOD_DAYS,
      });
      const s = res.value;
      const comp = s.composition.latest;
      const change = s.composition.change;
      const recent = s.daily.filter((d) => d.date > addDaysIso(today, -BODY_PERIOD_DAYS));
      return {
        available: true,
        as_of: today,
        goals,
        latest: s.latest && {
          date: s.latest.date,
          weight_kg: r1(s.latest.weightKg),
          trend_kg: r1(s.latest.trendKg),
        },
        weighings_last_28_days: recent.length,
        rate: s.rate && {
          kg_per_week: r2(s.rate.kgPerWeek),
          pct_per_week: r2(s.rate.pctPerWeek),
          from: s.rate.from,
          to: s.rate.to,
        },
        rate_assessment: s.rateAssessment && {
          goal: s.rateAssessment.goal,
          status: s.rateAssessment.status,
          recommended_pct_per_week: s.rateAssessment.range,
        },
        trend_change_28_days: s.periodChange && {
          delta_kg: r1(s.periodChange.deltaKg),
          from: s.periodChange.from,
          to: s.periodChange.to,
        },
        target,
        projection: s.projection && {
          remaining_kg: r1(s.projection.remainingKg),
          reached: s.projection.reached,
          weeks_at_current_rate: s.projection.weeksAtRate,
          eta: s.projection.eta,
          required_kg_per_week: r2(s.projection.requiredKgPerWeek),
          required_pct_per_week: r2(s.projection.requiredPctPerWeek),
          ambitious: s.projection.ambitious,
        },
        composition: comp && {
          date: comp.date,
          body_fat_pct: r1(comp.bodyFatPct),
          fat_mass_kg: r1(comp.fatMassKg),
          lean_mass_kg: r1(comp.leanMassKg),
          muscle_mass_kg: r1(comp.muscleMassKg),
          method: comp.method,
        },
        composition_change: change && {
          from: change.from.date,
          to: change.to.date,
          fat_mass_delta_kg: r1(change.fatMassDeltaKg),
          lean_mass_delta_kg: r1(change.leanMassDeltaKg),
          body_fat_delta_pct: r1(change.bodyFatDeltaPct),
        },
        measurements: Object.fromEntries(
          Object.entries(s.fields).map(([k, f]) => [
            k,
            { latest: r1(f.latest), date: f.date, change_28_days: r1(f.change) },
          ]),
        ),
        warnings: res.warnings.map((w) => w.message),
        data_quality: res.dataQuality,
        algorithms: [
          tagOf(WEIGHT_TREND_ALGORITHM),
          tagOf(COMPOSITION_ALGORITHM),
          tagOf(GOAL_PROGRESS_ALGORITHM),
        ],
      };
    },
    async get_recovery_status() {
      const from = addDaysIso(today, -RECOVERY_WINDOW_DAYS);
      const [p, acts, checkins, metrics] = await Promise.all([
        profile(),
        data.activities(from, today),
        data.checkins(from, today),
        data.metrics(from, today),
      ]);
      const st = trainingStatus({
        today,
        activities: acts,
        checkins,
        metrics: mergeMetricsByDay(metrics),
        sensitivity: (p.training.load_sensitivity ?? 'standard') as LoadSensitivity,
      });
      const r = st.readiness;
      const week = addDaysIso(today, -6);
      return {
        date: today,
        readiness: {
          level: r.level,
          checkin_today: r.hasCheckinToday,
          signals: r.signals.map((x) => ({ code: x.code, level: x.level, message: x.message })),
        },
        checkins_last_7_days: checkins
          .filter((c) => c.local_date >= week)
          .map((c) => ({
            date: c.local_date,
            sleep_duration_min: c.sleep_duration_min,
            sleep_quality: c.sleep_quality,
            fatigue: c.fatigue,
            stress: c.stress,
            soreness: c.soreness,
          })),
        checkin_scales: `notes de ${CHECKIN_SCALE_MIN} à ${CHECKIN_SCALE_MAX} : qualité du sommeil (haut = bon), fatigue, stress, courbatures (haut = élevé)`,
        load: st.srpe && {
          week_load: st.srpe.weekLoad,
          acute_chronic_ratio: st.srpe.ratio,
          ratio_threshold: r.ratioThreshold,
          /** Charge 7 jours / moyenne des 4 blocs précédents (1 = stable). */
          week_vs_previous_4: st.srpe.weeklyChange,
        },
        health_data: p.healthConsent
          ? 'incluses (FC de repos, VFC, douleur)'
          : 'non visibles : consentement santé non donné',
        algorithms: [tagOf(LOAD_METRICS_ALGORITHM), tagOf(READINESS_ALGORITHM)],
      };
    },
    async get_weekly_nutrition_summary({ from, to }) {
      const [types, plan, entries, water, acts] = await Promise.all([
        dayTypes(),
        data.plan(from, to),
        data.entries(from, to),
        data.hydration(from, to),
        data.activities(from, to),
      ]);
      const days: ReviewDayInput[] = datesBetween(from, to).map((date) => {
        const type = dayTypeFor(
          plan.find((p) => p.day.local_date === date)?.day.day_type_id,
          types,
        ).type;
        const ml = water.filter((w) => w.local_date === date).reduce((s, w) => s + w.volume_ml, 0);
        return {
          date,
          targets: targetsOf(type),
          carbLevel: type?.carb_level ?? null,
          trained: acts.some((a) => a.local_date === date),
          waterMl: ml > 0 ? ml : null,
        };
      });
      const review = nutritionReview(days, entries);
      const v = review.value;
      const a = v.average.average;
      return {
        from,
        to,
        days_in_period: v.average.daysInPeriod,
        days_logged: v.average.daysLogged,
        average_per_logged_day: {
          energy_kcal: r0(a.energy_kcal),
          protein_g: r1(a.protein_g),
          carbs_g: r1(a.carbs_g),
          fat_g: r1(a.fat_g),
          fiber_g: r1(a.fiber_g),
        },
        average_targets: v.averageTargets,
        days_near_energy_target: v.daysNearEnergyTarget,
        days_with_energy_target: v.daysWithEnergyTarget,
        days_protein_reached: v.daysProteinReached,
        days_with_protein_target: v.daysWithProteinTarget,
        meal_shares_pct: v.mealShares.map((m) => ({
          slot: m.slot,
          pct: Math.round(m.share * 100),
        })),
        carbs_by_level: v.carbsByLevel,
        energy_training_vs_rest: v.trainingVsRest,
        average_water_ml: v.averageWaterMl,
        highlights: v.highlights,
        per_day: v.days.map((d) => ({
          date: d.date,
          energy_kcal: r0(d.totals?.energy_kcal),
          protein_g: r1(d.totals?.protein_g),
          energy_pct_of_target: d.energyRatio === null ? null : Math.round(d.energyRatio * 100),
          trained: d.trained,
        })),
        warnings: review.warnings.map((w) => w.message),
        algorithm: algorithmTag(REVIEW_ALGORITHM),
      };
    },
    async search_foods({ query, limit }) {
      const rows = await data.searchFoods(query, limit ?? 8);
      for (const f of rows) seenFoods.set(f.id, f);
      return {
        results: rows.map((f) => ({
          id: f.id,
          name: f.name,
          brand: f.brand,
          source: f.source_code,
          basis: f.basis === 'ml' ? 'pour 100 ml' : 'pour 100 g',
          per_100: per100(f),
        })),
      };
    },
    async calculate_nutrition_summary({ items }) {
      const ctx = await proposalContext(items);
      const r = computeProposalLines(items, ctx);
      const unknown = r.errors.filter((e) => /inconnu|poids/.test(e));
      if (unknown.length)
        return { isError: true, content: unknown.join(' ') } satisfies ToolOutcome;
      return {
        lines: r.lines.map((l) => ({
          name: l.name,
          grams: l.grams,
          energy_kcal: r0(l.energy_kcal),
          protein_g: r1(l.protein_g),
        })),
        totals: r.totals,
        safety_issues: r.errors,
        warnings: r.warnings,
        algorithm: 'nutrition.portion@1.0.0',
      };
    },
    async create_meal_proposal(input) {
      const ctx = await proposalContext(input.items, input.date);
      return finishProposal('meal', input, validateMealProposal(input, ctx));
    },
    async create_day_template_proposal(input) {
      const ctx = await proposalContext(input.meals.flatMap((m) => m.items));
      return finishProposal('day_template', input, validateDayTemplateProposal(input, ctx));
    },
    async propose_target_change(input) {
      const ctx = await proposalContext([]);
      return finishProposal('target_change', input, validateTargetChange(input, ctx));
    },
    async propose_memory_update(input) {
      const ids = new Set((await memory()).map((m) => m.id));
      return finishProposal(
        'memory',
        { title: 'Mémoire du coach', rationale: input.content },
        validateMemoryProposal(input, ids),
      );
    },
    async get_nutrition_plan({ from, to }) {
      const [types, plan, acts, planned] = await Promise.all([
        dayTypes(),
        data.plan(from, to),
        data.activities(from, to),
        data.planned(from, to),
      ]);
      const lines = plan.flatMap((d) => d.items.map(planLine));
      const ctx = await proposalContext(lines);
      return {
        days: datesBetween(from, to).map((date) => {
          const day = plan.find((p) => p.day.local_date === date);
          const { type, fromPlan } = dayTypeFor(day?.day.day_type_id, types);
          const sessions = sessionsOf(
            planned.filter((p) => p.scheduled_on === date),
            acts.filter((a) => a.local_date === date),
          );
          const suggestion = types.length ? suggestDayType(sessions, types).value : null;
          const items = day?.items ?? [];
          const slots = [...new Set(items.map((i) => `${i.meal_slot}|${i.meal_label ?? ''}`))];
          return {
            date,
            day_type: type
              ? {
                  id: type.id,
                  name: type.name,
                  carb_level: type.carb_level,
                  energy_kcal: type.energy_kcal,
                  from_plan: fromPlan,
                }
              : null,
            suggested_day_type: suggestion
              ? { id: suggestion.dayTypeId, reasons: suggestion.reasons }
              : null,
            sessions: sessions.map((x) => ({
              sport: x.sport,
              duration: hm(x.durationMin),
              rpe: x.rpe,
              done: x.done,
            })),
            notes: day?.day.notes ?? null,
            planned_meals: slots.map((key) => {
              const [slot, label] = key.split('|');
              const r = computeProposalLines(
                items
                  .filter((i) => i.meal_slot === slot && (i.meal_label ?? '') === label)
                  .map(planLine),
                ctx,
              );
              return {
                meal_slot: slot,
                meal_label: label || null,
                items: r.lines.map((l) => ({ name: l.name, grams: l.grams })),
                totals: r.totals,
              };
            }),
            planned_totals: items.length
              ? computeProposalLines(items.map(planLine), ctx).totals
              : null,
          };
        }),
        algorithm: algorithmTag(DAY_TOTALS_ALGORITHM),
      };
    },
    async propose_nutrition_plan(input) {
      const dates = input.days.map((d) => d.date).sort();
      const from = dates[0] as string;
      const to = dates[dates.length - 1] as string;
      const [types, plan, acts, planned, templateRows] = await Promise.all([
        dayTypes(),
        data.plan(from, to),
        data.activities(from, to),
        data.planned(from, to),
        once('templates', () => data.templates()),
      ]);
      const templates = new Map<string, PlanTemplate>();
      for (const t of templateRows) {
        if (t.template.kind !== 'day') continue;
        const meals: PlanTemplate['meals'] = [];
        for (const i of [...t.items].sort((a, b) => a.position - b.position)) {
          const label = i.meal_label ?? null;
          let m = meals.find((x) => x.meal_slot === i.meal_slot && x.meal_label === label);
          if (!m) {
            m = { meal_slot: i.meal_slot as MealSlot, meal_label: label, items: [] };
            meals.push(m);
          }
          m.items.push({
            food_item_id: i.food_item_id,
            recipe_id: i.recipe_id,
            grams: Number(i.grams),
          });
        }
        templates.set(t.template.id, { id: t.template.id, name: t.template.name, meals });
      }
      const lines = input.days.flatMap((d) => [
        ...d.meals.flatMap((m) => m.items),
        ...(d.template_id
          ? (templates.get(d.template_id)?.meals.flatMap((m) => m.items) ?? [])
          : []),
      ]);
      const base = await proposalContext(lines);
      const doneIds = new Set(acts.map((a) => a.planned_session_id).filter(Boolean));
      const sessions = new Map<string, PlanSession[]>();
      const push = (date: string, x: PlanSession) =>
        sessions.set(date, [...(sessions.get(date) ?? []), x]);
      for (const a of acts)
        push(a.local_date, {
          sport: a.sport,
          title: a.title,
          durationMin: Math.round(a.duration_s / 60),
          rpe: a.rpe,
          done: true,
        });
      for (const p of planned)
        if (p.status === 'planned' && !doneIds.has(p.id))
          push(p.scheduled_on, {
            sport: p.sport,
            title: p.title,
            durationMin: p.planned_duration_min,
            rpe: p.target_rpe,
            done: false,
          });
      return finishProposal(
        'nutrition_plan',
        input,
        validateNutritionPlanProposal(input, {
          ...base,
          planDayTypes: types.map((t) => ({
            id: t.id,
            name: t.name,
            category: t.category,
            carb_level: t.carb_level,
            is_default: t.is_default,
            energy_kcal: t.energy_kcal,
          })),
          existing: new Map(
            plan.map((p) => [
              p.day.local_date,
              {
                updated_at: p.day.updated_at,
                day_type_id: p.day.day_type_id,
                item_ids: p.items.map((i) => i.id),
              },
            ]),
          ),
          sessions,
          templates,
        }),
      );
    },
  };

  return {
    label: (name: string) => COACH_TOOL_LABELS[name] ?? name,
    async run(name: string, rawInput: unknown): Promise<ToolOutcome> {
      if (!(name in coachToolInputSchemas))
        return { isError: true, content: `Outil inconnu : ${name}.` };
      const tool = name as CoachToolName;
      const parsed = coachToolInputSchemas[tool].safeParse(rawInput);
      if (!parsed.success) {
        const msg = parsed.error.issues
          .map((i) => `${i.path.join('.') || 'entrée'} : ${i.message}`)
          .join(' ; ');
        return { isError: true, content: `Entrée invalide. ${msg}` };
      }
      try {
        const handler = handlers[tool] as (i: unknown) => Promise<unknown>;
        const out = await handler(parsed.data);
        if (isOutcome(out)) return out;
        return { isError: false, content: JSON.stringify(out) };
      } catch (e) {
        console.error('coach tool error', tool, e);
        return {
          isError: true,
          content:
            'Lecture impossible pour le moment. Dis-le à l’utilisateur sans inventer de données.',
        };
      }
    },
  };
}

export type Toolbox = ReturnType<typeof createToolbox>;

export function isOutcome(v: unknown): v is ToolOutcome {
  return (
    typeof v === 'object' &&
    v !== null &&
    'isError' in v &&
    'content' in v &&
    typeof (v as ToolOutcome).content === 'string'
  );
}
