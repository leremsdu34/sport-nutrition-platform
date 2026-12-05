import type { FoodItemRow } from '@tandem/api-client';
import type { MealPhotoCandidate, NutrientValues } from '@tandem/domain';
import { foodLineNutrients, sumNutrients } from '@tandem/nutrition-engine';
import type { parseMealPhotoItems } from '@tandem/validation';

import { asFood } from '@/features/nutrition/model';

/**
 * Lignes à corriger après l'analyse d'une photo. Chaque correction tient en deux gestes :
 * toucher la ligne, puis choisir un autre aliment, une autre quantité ou « Retirer ».
 * Les valeurs sont calculées par le moteur (nutrition.portion) à partir de la base.
 */
export interface ReviewLine {
  key: string;
  /** Ce que le modèle a reconnu (null pour un aliment ajouté à la main). */
  label: string | null;
  estimate: { grams: number; low: number; high: number } | null;
  confidence: number | null;
  candidates: MealPhotoCandidate[];
  /** Index du candidat retenu ; -1 si un aliment a été choisi à la main ou si rien ne correspond. */
  choice: number;
  /** Aliment choisi à la main (recherche), à la place des propositions. */
  pickedId: string | null;
  grams: number;
  removed: boolean;
}

type Items = ReturnType<typeof parseMealPhotoItems>;

export function initialLines(items: Items): ReviewLine[] {
  return items.map((it, i) => ({
    key: `ai-${i}`,
    label: it.label,
    estimate: { grams: it.grams, low: it.grams_low, high: it.grams_high },
    confidence: it.confidence,
    candidates: it.candidates as MealPhotoCandidate[],
    choice: it.candidates.length ? 0 : -1,
    pickedId: null,
    grams: Math.round(it.grams),
    removed: false,
  }));
}

/** Aliment retenu pour une ligne : ligne de la base, ou produit Open Food Facts à enregistrer. */
export type LineFood =
  | { kind: 'food'; food: FoodItemRow }
  | { kind: 'off'; off: Extract<MealPhotoCandidate, { kind: 'off' }> }
  | { kind: 'read'; read: Extract<MealPhotoCandidate, { kind: 'read' }> };

export function lineFood(line: ReviewLine, foods: ReadonlyMap<string, FoodItemRow>): LineFood | null {
  if (line.pickedId) {
    const food = foods.get(line.pickedId);
    return food ? { kind: 'food', food } : null;
  }
  const c = line.choice >= 0 ? line.candidates[line.choice] : undefined;
  if (!c) return null;
  if (c.kind === 'off') return { kind: 'off', off: c };
  if (c.kind === 'read') return { kind: 'read', read: c };
  const food = foods.get(c.food_item_id);
  return food ? { kind: 'food', food } : null;
}

export function candidateName(c: MealPhotoCandidate) {
  return c.brand ? `${c.name} (${c.brand})` : c.name;
}

export function lineFoodName(f: LineFood) {
  return f.kind === 'food' ? f.food.name : f.kind === 'off' ? f.off.name : f.read.name;
}

export function lineBasis(f: LineFood | null): 'g' | 'ml' {
  return f ? (f.kind === 'food' ? f.food.basis : f.kind === 'off' ? f.off.basis : f.read.basis) : 'g';
}

export function lineNutrients(line: ReviewLine, foods: ReadonlyMap<string, FoodItemRow>): NutrientValues | null {
  const f = lineFood(line, foods);
  if (!f || line.removed || !(line.grams > 0)) return null;
  const per100 = f.kind === 'food' ? asFood(f.food) : f.kind === 'off' ? f.off.nutrients : f.read.nutrients;
  return foodLineNutrients(per100, line.grams);
}

export function mealTotals(lines: readonly ReviewLine[], foods: ReadonlyMap<string, FoodItemRow>) {
  const values = lines.flatMap((l) => {
    const n = lineNutrients(l, foods);
    return n ? [n] : [];
  });
  return values.length ? sumNutrients(values) : null;
}

/** Identifiants d'aliments de la base à charger pour afficher et calculer les lignes. */
export function lineFoodIds(lines: readonly ReviewLine[]): string[] {
  return [
    ...new Set(
      lines.flatMap((l) => [
        ...(l.pickedId ? [l.pickedId] : []),
        ...l.candidates.flatMap((c) => (c.kind === 'food' ? [c.food_item_id] : [])),
      ]),
    ),
  ].sort();
}

/** Ligne ajoutée à la main (aliment oublié par l'analyse). */
export function manualLine(key: string, foodId: string, grams: number): ReviewLine {
  return {
    key,
    label: null,
    estimate: null,
    confidence: null,
    candidates: [],
    choice: -1,
    pickedId: foodId,
    grams: Math.round(grams),
    removed: false,
  };
}
