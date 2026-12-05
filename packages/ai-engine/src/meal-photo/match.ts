import type { FoodItemRow } from '@tandem/api-client';
import {
  emptyNutrients,
  MEAL_PHOTO_MAX_CANDIDATES,
  type MealPhotoCandidate,
  type MealPhotoItem,
} from '@tandem/domain';
import type { OffFood } from '@tandem/integrations';
import type { MealPhotoModelItem } from '@tandem/validation';

/**
 * Correspondance des éléments reconnus avec la base (dossier Phase 0 § 13.4, étape 3) :
 *  1. search_foods (tes aliments d'abord, puis CIQUAL) pour chaque terme proposé par le modèle,
 *     du plus précis au plus général ;
 *  2. produit emballé dont la marque est lisible et absent de tes aliments : Open Food Facts.
 * Le modèle ne choisit jamais l'aliment : il propose des mots, la base répond. Les valeurs
 * nutritionnelles restent celles de la base (ou de l'étiquette pour Open Food Facts).
 */
export interface MatchDeps {
  search(query: string, limit: number): Promise<FoodItemRow[]>;
  searchOff?: (query: string) => Promise<OffFood[]>;
  /** Requêtes Open Food Facts au plus par photo (quota de leur API de recherche). */
  maxOffQueries?: number;
}

/** Comparaison insensible aux accents et à la casse. */
const foldText = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const foodCandidate = (f: FoodItemRow): MealPhotoCandidate => ({
  kind: 'food',
  food_item_id: f.id,
  name: f.name,
  brand: f.brand,
  source_code: f.source_code,
});

const offCandidate = (o: OffFood): MealPhotoCandidate => ({
  kind: 'off',
  barcode: o.barcode,
  name: o.name,
  brand: o.brand,
  basis: o.basis,
  nutrients: o.nutrients,
});

/**
 * Capture d'écran : valeurs affichées pour la quantité notée, ramenées à 100 g. Aucune
 * proposition si elles sont incohérentes (plus de 900 kcal ou de 100 g de macros pour 100 g).
 */
export function readCandidate(item: MealPhotoModelItem): MealPhotoCandidate | null {
  const shown = item.shown;
  if (!shown || shown.energy_kcal === null || !(item.grams > 0)) return null;
  const per100 = (v: number | null) => (v === null ? null : Math.round((v * 1000) / item.grams) / 10);
  const nutrients = {
    ...emptyNutrients(),
    energy_kcal: per100(shown.energy_kcal),
    protein_g: per100(shown.protein_g),
    carbs_g: per100(shown.carbs_g),
    fat_g: per100(shown.fat_g),
  };
  const macros = (nutrients.protein_g ?? 0) + (nutrients.carbs_g ?? 0) + (nutrients.fat_g ?? 0);
  if ((nutrients.energy_kcal ?? 0) > 900 || macros > 100.5) return null;
  return { kind: 'read', name: item.name.slice(0, 200), brand: item.brand, basis: 'g', nutrients };
}

export async function matchItems(
  items: readonly MealPhotoModelItem[],
  deps: MatchDeps,
): Promise<MealPhotoItem[]> {
  let offBudget = deps.maxOffQueries ?? 2;
  const searched = new Map<string, Promise<FoodItemRow[]>>();
  const search = (q: string) => {
    const key = foldText(q);
    let p = searched.get(key);
    if (!p) {
      p = deps.search(q, 6).catch(() => []);
      searched.set(key, p);
    }
    return p;
  };

  return Promise.all(
    items.map(async (item): Promise<MealPhotoItem> => {
      const terms = [...item.search_terms];
      if (!terms.some((t) => foldText(t) === foldText(item.name))) terms.push(item.name);
      const seen = new Set<string>();
      const found: FoodItemRow[] = [];
      for (const t of terms.slice(0, 4)) {
        for (const f of await search(t)) {
          if (!seen.has(f.id)) {
            seen.add(f.id);
            found.push(f);
          }
        }
      }
      let candidates: MealPhotoCandidate[] = found.slice(0, MEAL_PHOTO_MAX_CANDIDATES).map(foodCandidate);

      if (item.packaged && item.brand) {
        const brand = foldText(item.brand);
        const own = found.filter((f) => f.owner_user_id && f.brand && foldText(f.brand).includes(brand));
        if (own.length) {
          // Le produit est déjà dans tes aliments (scanné ou créé) : il passe en tête.
          candidates = [...own.map(foodCandidate), ...candidates.filter((c) => !own.some((o) => c.kind === 'food' && c.food_item_id === o.id))];
        } else if (deps.searchOff && offBudget > 0) {
          offBudget -= 1;
          const off = await deps.searchOff(`${item.brand} ${item.name}`).catch(() => []);
          const ownBarcodes = new Set(found.map((f) => f.barcode).filter(Boolean));
          candidates = [
            ...off.filter((o) => !ownBarcodes.has(o.barcode)).slice(0, 2).map(offCandidate),
            ...candidates,
          ];
        }
      }

      // Capture d'écran : les valeurs lues passent en tête, la base reste proposée à côté.
      const read = readCandidate(item);
      if (read) candidates = [read, ...candidates];

      return {
        label: item.name,
        grams: item.grams,
        grams_low: item.grams_low,
        grams_high: item.grams_high,
        confidence: Math.round(item.confidence * 100) / 100,
        packaged: item.packaged,
        candidates: candidates.slice(0, MEAL_PHOTO_MAX_CANDIDATES),
      };
    }),
  );
}
