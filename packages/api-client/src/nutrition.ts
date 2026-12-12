import type { Database, Json } from '@tandem/domain';
import {
  applyTemplateInputSchema,
  barcodeSchema,
  dayTypeInputSchema,
  foodEntryInputSchema,
  foodEntryUpdateSchema,
  foodItemInputSchema,
  foodLineInputSchema,
  foodPortionInputSchema,
  hydrationInputSchema,
  recipeIngredientInputSchema,
  recipeInputSchema,
  searchQuerySchema,
  templateInputSchema,
  type ApplyTemplateInput,
  type DayTypeInput,
  type FoodEntryInput,
  type FoodEntryUpdate,
  type FoodItemInput,
  type FoodLineInput,
  type FoodPortionInput,
  type HydrationInput,
  type RecipeIngredientInput,
  type RecipeInput,
  type TemplateInput,
} from '@tandem/validation';
import type { TandemClient } from './client';

/**
 * NutritionService (cahier § 7 et § 15) : référentiel, journal, recettes, types de journée,
 * modèles et plan. Les valeurs nutritionnelles des saisies sont calculées par le moteur
 * (@tandem/nutrition-engine) avant l'appel ; ce service valide et enregistre.
 * La RLS et les droits par colonne restent la garantie côté base.
 */
type Tables = Database['public']['Tables'];
export type FoodSourceRow = Tables['food_sources']['Row'];
export type FoodItemRow = Tables['food_items']['Row'];
export type FoodPortionRow = Tables['food_portions']['Row'];
export type RecipeRow = Tables['recipes']['Row'];
export type RecipeIngredientRow = Tables['recipe_ingredients']['Row'];
export type DayTypeRow = Tables['nutrition_day_types']['Row'];
export type TargetHistoryRow = Tables['nutrition_target_history']['Row'];
export type TemplateRow = Tables['nutrition_templates']['Row'];
export type TemplateItemRow = Tables['nutrition_template_items']['Row'];
export type PlanDayRow = Tables['nutrition_plan_days']['Row'];
export type PlanItemRow = Tables['nutrition_plan_items']['Row'];
export type FoodEntryRow = Tables['food_entries']['Row'];
export type FoodCompletionRow = Tables['food_item_completions']['Row'];
/** Valeurs pour 100 g (ou 100 ml) qu'un utilisateur peut compléter. */
export const COMPLETABLE_NUTRIENTS = [
  'energy_kcal',
  'protein_g',
  'carbs_g',
  'sugars_g',
  'fat_g',
  'sat_fat_g',
  'fiber_g',
  'salt_g',
  'alcohol_g',
] as const;
export type CompletableNutrient = (typeof COMPLETABLE_NUTRIENTS)[number];
export type FoodCompletion = Partial<Record<CompletableNutrient, number>>;

/**
 * Aliment du référentiel avec les valeurs que l'utilisateur a complétées (seules les valeurs
 * inconnues du référentiel sont remplies ; une valeur mesurée n'est jamais remplacée).
 */
export function withCompletion(food: FoodItemRow, c: Partial<FoodCompletionRow> | undefined): FoodItemRow {
  if (!c) return food;
  const out = { ...food };
  for (const k of COMPLETABLE_NUTRIENTS) {
    const v = c[k];
    if ((out[k] === null || out[k] === undefined) && v !== null && v !== undefined) out[k] = Number(v);
  }
  return out;
}
/** Aliment récent et sa dernière quantité notée. */
export interface RecentFood {
  foodItemId: string;
  quantity: number;
  unit: FoodEntryRow['unit'];
  portionLabel: string | null;
  /** Nombre de saisies de l'aliment parmi les 200 dernières (aliments habituels). */
  count: number;
}
export type HydrationRow = Tables['hydration_logs']['Row'];

export interface RecipeDetail {
  recipe: RecipeRow;
  ingredients: RecipeIngredientRow[];
}
export interface TemplateDetail {
  template: TemplateRow;
  items: TemplateItemRow[];
}
export interface PlanDay {
  day: PlanDayRow;
  items: PlanItemRow[];
}

/** Ligne existante (id) à mettre à jour, ou nouvelle ligne. */
export type WithOptionalId<T> = T & { id?: string | undefined };

function unwrap<T>({ data, error }: { data: T; error: unknown }): T {
  if (error) throw error;
  return data;
}

const uniq = <T>(xs: readonly T[]) => [...new Set(xs)];
function omit<T extends object, K extends keyof T>(o: T, keys: readonly K[]): Omit<T, K> {
  const out = { ...o };
  for (const k of keys) delete out[k];
  return out;
}

export function createNutritionService(client: TandemClient) {
  /** Remplace les lignes d'un parent : insère les nouvelles avant de retirer les anciennes. */
  async function replaceLines<T extends Record<string, unknown>>(
    table: 'recipe_ingredients' | 'nutrition_template_items' | 'nutrition_plan_items',
    parentKey: 'recipe_id' | 'template_id' | 'plan_day_id',
    parentId: string,
    lines: readonly WithOptionalId<T>[],
    updatable: readonly string[],
  ) {
    const existing = ((await client
      .from(table)
      .select('id')
      .eq(parentKey as never, parentId)
      .then(unwrap)) ?? []) as { id: string }[];
    const keep = new Set(lines.map((l) => l.id).filter((x): x is string => !!x));
    for (const l of lines.filter((x) => x.id && existing.some((e) => e.id === x.id))) {
      const patch = Object.fromEntries(updatable.map((k) => [k, l[k] ?? null]));
      await client.from(table).update(patch as never).eq('id', l.id as string).then(unwrap);
    }
    const fresh = lines
      .filter((l) => !l.id || !existing.some((e) => e.id === l.id))
      .map((l) => ({ ...omit(l, ['id']), [parentKey]: parentId }));
    if (fresh.length) await client.from(table).insert(fresh as never).then(unwrap);
    const stale = existing.filter((e) => !keep.has(e.id)).map((e) => e.id);
    if (stale.length) await client.from(table).delete().in('id', stale).then(unwrap);
  }

  /** Ajoute aux aliments du référentiel les valeurs complétées par l'utilisateur. */
  async function completeRows(rows: FoodItemRow[]): Promise<FoodItemRow[]> {
    const ids = rows.filter((r) => !r.owner_user_id && COMPLETABLE_NUTRIENTS.some((k) => r[k] === null)).map((r) => r.id);
    if (!ids.length) return rows;
    const done = (await client
      .from('food_item_completions')
      .select('*')
      .in('food_item_id', ids)
      .then(unwrap)) as FoodCompletionRow[];
    if (!done.length) return rows;
    const by = new Map(done.map((c) => [c.food_item_id, c]));
    return rows.map((r) => withCompletion(r, by.get(r.id)));
  }

  return {
    // ---------- Référentiel et aliments personnels ----------
    async listSources(): Promise<FoodSourceRow[]> {
      return (await client.from('food_sources').select('*').then(unwrap)) as FoodSourceRow[];
    },

    async searchFoods(query: string, limit = 30): Promise<FoodItemRow[]> {
      const q = searchQuerySchema.parse(query);
      const rows = (await client.rpc('search_foods', { p_query: q, p_limit: limit }).then(unwrap)) as FoodItemRow[];
      return completeRows(rows);
    },

    async getFoods(ids: readonly string[]): Promise<FoodItemRow[]> {
      const list = uniq(ids);
      if (!list.length) return [];
      const rows = (await client.from('food_items').select('*').in('id', list).then(unwrap)) as FoodItemRow[];
      return completeRows(rows);
    },

    /**
     * Complète les valeurs manquantes d'un aliment, gardées pour les prochaines fois (demande de
     * Remi du 12/12/2026) : un aliment personnel (créé, scanné, estimé) est modifié ; un aliment du
     * référentiel reçoit une complétion propre à l'utilisateur. Seules les valeurs inconnues sont
     * prises en compte. Renvoie l'aliment complété.
     */
    async completeFood(food: FoodItemRow, values: FoodCompletion): Promise<FoodItemRow> {
      const missing = Object.fromEntries(
        COMPLETABLE_NUTRIENTS.flatMap((k) =>
          (food[k] === null || food[k] === undefined) && values[k] !== undefined ? [[k, values[k]]] : [],
        ),
      ) as FoodCompletion;
      if (!Object.keys(missing).length) return food;
      if (food.owner_user_id) {
        return (await client
          .from('food_items')
          .update(missing)
          .eq('id', food.id)
          .select('*')
          .single()
          .then(unwrap)) as FoodItemRow;
      }
      // La ligne déjà gardée est relue pour ne pas effacer une complétion précédente.
      const previous = (await client
        .from('food_item_completions')
        .select('*')
        .eq('food_item_id', food.id)
        .maybeSingle()
        .then(unwrap)) as FoodCompletionRow | null;
      const keep = Object.fromEntries(
        COMPLETABLE_NUTRIENTS.flatMap((k) => (previous?.[k] != null ? [[k, Number(previous[k])]] : [])),
      ) as FoodCompletion;
      const row = (await client
        .from('food_item_completions')
        .upsert({ food_item_id: food.id, ...keep, ...missing }, { onConflict: 'user_id,food_item_id' })
        .select('*')
        .single()
        .then(unwrap)) as FoodCompletionRow;
      return withCompletion(food, row);
    },

    /** Produit déjà enregistré par l'utilisateur pour ce code-barres (évite un nouvel appel externe). */
    async findOwnByBarcode(barcode: string): Promise<FoodItemRow | null> {
      const code = barcodeSchema.parse(barcode);
      const rows = (await client
        .from('food_items')
        .select('*')
        .eq('barcode', code)
        .not('owner_user_id', 'is', null)
        .limit(1)
        .then(unwrap)) as FoodItemRow[];
      return rows[0] ?? null;
    },

    async listOwnFoods(): Promise<FoodItemRow[]> {
      return (await client
        .from('food_items')
        .select('*')
        .not('owner_user_id', 'is', null)
        .order('name')
        .then(unwrap)) as FoodItemRow[];
    },

    async createFood(input: FoodItemInput): Promise<FoodItemRow> {
      const v = foodItemInputSchema.parse(input);
      const { micros, ...rest } = v;
      return (await client
        .from('food_items')
        .insert({ ...rest, micros: micros as Json })
        .select('*')
        .single()
        .then(unwrap)) as FoodItemRow;
    },

    async updateFood(id: string, input: FoodItemInput): Promise<FoodItemRow> {
      const { micros, ...rest } = omit(foodItemInputSchema.parse(input), ['source_code', 'barcode']);
      return (await client
        .from('food_items')
        .update({ ...rest, micros: micros as Json })
        .eq('id', id)
        .select('*')
        .single()
        .then(unwrap)) as FoodItemRow;
    },

    /** Refusé (23503) si l'aliment sert dans une recette ou un modèle. */
    async deleteFood(id: string) {
      await client.from('food_items').delete().eq('id', id).then(unwrap);
    },

    async listPortions(foodIds: readonly string[]): Promise<FoodPortionRow[]> {
      const list = uniq(foodIds);
      if (!list.length) return [];
      return (await client
        .from('food_portions')
        .select('*')
        .in('food_item_id', list)
        .order('grams')
        .then(unwrap)) as FoodPortionRow[];
    },

    async addPortion(input: FoodPortionInput): Promise<FoodPortionRow> {
      return (await client
        .from('food_portions')
        .insert(foodPortionInputSchema.parse(input))
        .select('*')
        .single()
        .then(unwrap)) as FoodPortionRow;
    },

    async listFavoriteIds(): Promise<string[]> {
      const rows = (await client
        .from('food_favorites')
        .select('food_item_id')
        .order('created_at', { ascending: false })
        .then(unwrap)) as { food_item_id: string }[];
      return rows.map((r) => r.food_item_id);
    },

    async setFavorite(foodItemId: string, favorite: boolean) {
      if (favorite) {
        const { error } = await client.from('food_favorites').insert({ food_item_id: foodItemId });
        if (error && (error as { code?: string }).code !== '23505') throw error;
      } else {
        await client.from('food_favorites').delete().eq('food_item_id', foodItemId).then(unwrap);
      }
    },

    /**
     * Aliments récemment saisis, du plus récent au plus ancien, sans doublon, avec la dernière
     * quantité notée pour les ressaisir d'un geste (demande de Remi du 08/12/2026) et le nombre
     * de saisies, pour les proposer en premier pendant la recherche (11/12/2026).
     */
    async recentFoods(limit = 60): Promise<RecentFood[]> {
      const rows = (await client
        .from('food_entries')
        .select('food_item_id, quantity, unit, portion_label')
        .not('food_item_id', 'is', null)
        .order('created_at', { ascending: false })
        .limit(200)
        .then(unwrap)) as Pick<FoodEntryRow, 'food_item_id' | 'quantity' | 'unit' | 'portion_label'>[];
      const byId = new Map<string, RecentFood>();
      for (const r of rows) {
        if (!r.food_item_id) continue;
        const seen = byId.get(r.food_item_id);
        if (seen) seen.count += 1;
        else
          byId.set(r.food_item_id, {
            foodItemId: r.food_item_id,
            quantity: Number(r.quantity),
            unit: r.unit,
            portionLabel: r.portion_label,
            count: 1,
          });
      }
      return [...byId.values()].slice(0, limit);
    },

    // ---------- Journal ----------
    async listEntries(from: string, to: string): Promise<FoodEntryRow[]> {
      return (await client
        .from('food_entries')
        .select('*')
        .gte('local_date', from)
        .lte('local_date', to)
        .order('local_date')
        .order('created_at')
        .then(unwrap)) as FoodEntryRow[];
    },

    /** Saisies d'un aliment dont au moins une valeur principale est inconnue (à compléter). */
    async listIncompleteEntriesOf(foodItemId: string): Promise<FoodEntryRow[]> {
      return (await client
        .from('food_entries')
        .select('*')
        .eq('food_item_id', foodItemId)
        .or(COMPLETABLE_NUTRIENTS.map((k) => `${k}.is.null`).join(','))
        .order('local_date', { ascending: false })
        .limit(200)
        .then(unwrap)) as FoodEntryRow[];
    },

    async addEntries(inputs: readonly FoodEntryInput[]): Promise<FoodEntryRow[]> {
      if (!inputs.length) return [];
      const rows = inputs.map((i) => {
        const { micros, ...rest } = foodEntryInputSchema.parse(i);
        return { ...rest, micros: micros as Json };
      });
      return (await client.from('food_entries').insert(rows).select('*').then(unwrap)) as FoodEntryRow[];
    },

    async updateEntry(id: string, input: FoodEntryUpdate): Promise<FoodEntryRow> {
      const { micros, ...rest } = foodEntryUpdateSchema.parse(input);
      return (await client
        .from('food_entries')
        .update({ ...rest, micros: micros as Json })
        .eq('id', id)
        .select('*')
        .single()
        .then(unwrap)) as FoodEntryRow;
    },

    async deleteEntry(id: string) {
      await client.from('food_entries').delete().eq('id', id).then(unwrap);
    },

    // ---------- Hydratation ----------
    async listHydration(from: string, to: string): Promise<HydrationRow[]> {
      return (await client
        .from('hydration_logs')
        .select('*')
        .gte('local_date', from)
        .lte('local_date', to)
        .order('created_at')
        .then(unwrap)) as HydrationRow[];
    },
    async addHydration(input: HydrationInput) {
      await client.from('hydration_logs').insert(hydrationInputSchema.parse(input)).then(unwrap);
    },
    async deleteHydration(id: string) {
      await client.from('hydration_logs').delete().eq('id', id).then(unwrap);
    },

    // ---------- Recettes ----------
    async listRecipes(): Promise<RecipeDetail[]> {
      const recipes = (await client
        .from('recipes')
        .select('*')
        .order('is_favorite', { ascending: false })
        .order('name')
        .then(unwrap)) as RecipeRow[];
      if (!recipes.length) return [];
      const ingredients = (await client
        .from('recipe_ingredients')
        .select('*')
        .in(
          'recipe_id',
          recipes.map((r) => r.id),
        )
        .order('position')
        .then(unwrap)) as RecipeIngredientRow[];
      return recipes.map((recipe) => ({
        recipe,
        ingredients: ingredients.filter((i) => i.recipe_id === recipe.id),
      }));
    },

    async saveRecipe(
      id: string | null,
      input: RecipeInput,
      ingredients: readonly WithOptionalId<RecipeIngredientInput>[],
    ): Promise<string> {
      const r = recipeInputSchema.parse(input);
      const lines = ingredients.map((l, i) => ({
        ...recipeIngredientInputSchema.parse({ ...l, position: i + 1 }),
        id: l.id,
      }));
      let recipeId = id;
      if (recipeId) {
        await client.from('recipes').update(r).eq('id', recipeId).then(unwrap);
      } else {
        const row = (await client.from('recipes').insert(r).select('id').single().then(unwrap)) as { id: string };
        recipeId = row.id;
      }
      await replaceLines('recipe_ingredients', 'recipe_id', recipeId, lines, [
        'food_item_id',
        'quantity',
        'unit',
        'portion_label',
        'grams',
        'position',
      ]);
      return recipeId;
    },

    async setRecipeFavorite(id: string, favorite: boolean) {
      await client.from('recipes').update({ is_favorite: favorite }).eq('id', id).then(unwrap);
    },

    async duplicateRecipe(id: string, name?: string): Promise<string> {
      return (await client.rpc('duplicate_recipe', { p_id: id, p_name: name ?? null }).then(unwrap)) as string;
    },

    /** Refusé (23503) si la recette sert dans un modèle ; le journal garde ses instantanés. */
    async deleteRecipe(id: string) {
      await client.from('recipes').delete().eq('id', id).then(unwrap);
    },

    // ---------- Types de journée ----------
    async listDayTypes(): Promise<DayTypeRow[]> {
      return (await client
        .from('nutrition_day_types')
        .select('*')
        .order('position')
        .order('name')
        .then(unwrap)) as DayTypeRow[];
    },

    async saveDayType(id: string | null, input: DayTypeInput): Promise<DayTypeRow> {
      const { meal_split, ...rest } = dayTypeInputSchema.parse(input);
      const v = { ...rest, ...(meal_split ? { meal_split: meal_split as Json } : {}) };
      if (v.is_default) {
        // Un seul type par défaut : on retire l'ancien avant d'enregistrer le nouveau.
        let q = client.from('nutrition_day_types').update({ is_default: false }).eq('is_default', true);
        if (id) q = q.neq('id', id);
        await q.then(unwrap);
      }
      const query = id
        ? client.from('nutrition_day_types').update(v).eq('id', id)
        : client.from('nutrition_day_types').insert(v);
      return (await query.select('*').single().then(unwrap)) as DayTypeRow;
    },

    async deleteDayType(id: string) {
      await client.from('nutrition_day_types').delete().eq('id', id).then(unwrap);
    },

    async listTargetHistory(limit = 50): Promise<TargetHistoryRow[]> {
      return (await client
        .from('nutrition_target_history')
        .select('*')
        .order('changed_at', { ascending: false })
        .limit(limit)
        .then(unwrap)) as TargetHistoryRow[];
    },

    // ---------- Modèles (journées types et repas types) ----------
    async listTemplates(): Promise<TemplateDetail[]> {
      const templates = (await client
        .from('nutrition_templates')
        .select('*')
        .order('is_favorite', { ascending: false })
        .order('name')
        .then(unwrap)) as TemplateRow[];
      if (!templates.length) return [];
      const items = (await client
        .from('nutrition_template_items')
        .select('*')
        .in(
          'template_id',
          templates.map((t) => t.id),
        )
        .order('position')
        .then(unwrap)) as TemplateItemRow[];
      return templates.map((template) => ({ template, items: items.filter((i) => i.template_id === template.id) }));
    },

    async saveTemplate(
      id: string | null,
      input: TemplateInput,
      items: readonly WithOptionalId<FoodLineInput>[],
    ): Promise<string> {
      const v = templateInputSchema.parse(input);
      const lines = items.map((l, i) => ({ ...foodLineInputSchema.parse({ ...l, position: i + 1 }), id: l.id }));
      let templateId = id;
      if (templateId) {
        await client.from('nutrition_templates').update(omit(v, ['kind'])).eq('id', templateId).then(unwrap);
      } else {
        const row = (await client.from('nutrition_templates').insert(v).select('id').single().then(unwrap)) as {
          id: string;
        };
        templateId = row.id;
      }
      // food_item_id / recipe_id ne sont pas modifiables : une ligne qui change d'aliment est recréée.
      await replaceLines(
        'nutrition_template_items',
        'template_id',
        templateId,
        lines,
        ['meal_slot', 'meal_label', 'quantity', 'unit', 'portion_label', 'grams', 'position'],
      );
      return templateId;
    },

    async duplicateTemplate(id: string, name?: string): Promise<string> {
      return (await client.rpc('duplicate_template', { p_id: id, p_name: name ?? null }).then(unwrap)) as string;
    },

    async deleteTemplate(id: string) {
      await client.from('nutrition_templates').delete().eq('id', id).then(unwrap);
    },

    /** Copie les repas d'un modèle dans le plan des dates choisies ; renvoie le nombre de jours. */
    async applyTemplate(input: ApplyTemplateInput): Promise<number> {
      const v = applyTemplateInputSchema.parse(input);
      return (await client
        .rpc('apply_nutrition_template', {
          p_template_id: v.template_id,
          p_dates: v.dates,
          p_replace: v.replace,
          p_slot: v.slot,
        })
        .then(unwrap)) as number;
    },

    // ---------- Plan daté ----------
    async listPlan(from: string, to: string): Promise<PlanDay[]> {
      const days = (await client
        .from('nutrition_plan_days')
        .select('*')
        .gte('local_date', from)
        .lte('local_date', to)
        .order('local_date')
        .then(unwrap)) as PlanDayRow[];
      if (!days.length) return [];
      const items = (await client
        .from('nutrition_plan_items')
        .select('*')
        .in(
          'plan_day_id',
          days.map((d) => d.id),
        )
        .order('position')
        .then(unwrap)) as PlanItemRow[];
      return days.map((day) => ({ day, items: items.filter((i) => i.plan_day_id === day.id) }));
    },

    /** Fixe (ou retire, null) le type de journée d'une date. Jamais appliqué sans action de l'utilisateur. */
    async setPlanDayType(date: string, dayTypeId: string | null): Promise<PlanDayRow> {
      const existing = (await client
        .from('nutrition_plan_days')
        .select('*')
        .eq('local_date', date)
        .maybeSingle()
        .then(unwrap)) as PlanDayRow | null;
      const query = existing
        ? client.from('nutrition_plan_days').update({ day_type_id: dayTypeId }).eq('id', existing.id)
        : client.from('nutrition_plan_days').insert({ local_date: date, day_type_id: dayTypeId });
      return (await query.select('*').single().then(unwrap)) as PlanDayRow;
    },

    async addPlanItem(date: string, input: FoodLineInput): Promise<PlanItemRow> {
      const v = foodLineInputSchema.parse(input);
      let day = (await client
        .from('nutrition_plan_days')
        .select('*')
        .eq('local_date', date)
        .maybeSingle()
        .then(unwrap)) as PlanDayRow | null;
      if (!day) {
        day = (await client
          .from('nutrition_plan_days')
          .insert({ local_date: date })
          .select('*')
          .single()
          .then(unwrap)) as PlanDayRow;
      }
      return (await client
        .from('nutrition_plan_items')
        .insert({ ...v, plan_day_id: day.id })
        .select('*')
        .single()
        .then(unwrap)) as PlanItemRow;
    },

    async deletePlanItem(id: string) {
      await client.from('nutrition_plan_items').delete().eq('id', id).then(unwrap);
    },

    async clearPlanDay(id: string) {
      await client.from('nutrition_plan_days').delete().eq('id', id).then(unwrap);
    },
  };
}

export type NutritionService = ReturnType<typeof createNutritionService>;
