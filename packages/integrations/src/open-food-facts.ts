/**
 * Open Food Facts (base ODbL, contenus sous licences libres) : lecture d'un produit par code-barres.
 * Obligations (Phase 0 § 15.1) : attribution visible, User-Agent identifiant l'app, respect des
 * quotas, pas de fusion avec une base propriétaire non redistribuable.
 *
 * Les valeurs d'Open Food Facts sont celles de l'étiquette, saisies par des contributeurs : elles
 * sont « déclarées » et l'utilisateur les vérifie avant tout enregistrement (cahier § 7.3).
 */
import type { FoodBasis, Micronutrient, NutrientValues } from '@tandem/domain';

export const OFF_ATTRIBUTION = 'Données Open Food Facts (openfoodfacts.org), licence ODbL';
export const OFF_LICENSE_URL = 'https://opendatacommons.org/licenses/odbl/1-0/';
export const OFF_USER_AGENT = 'Tandem/0.6 (application de suivi sport et nutrition)';
const OFF_FIELDS = [
  'code',
  'product_name',
  'product_name_fr',
  'generic_name_fr',
  'brands',
  'quantity',
  'product_quantity_unit',
  'serving_size',
  'serving_quantity',
  'nutriments',
  'categories_tags',
  'nutrition_data_per',
  'last_modified_t',
].join(',');

/** Vérifie la clé de contrôle d'un code EAN-8, UPC-A (12), EAN-13 ou GTIN-14. */
export function isValidGtin(code: string): boolean {
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop() as number;
  const sum = digits
    .reverse()
    .reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/** Normalise un code saisi (espaces, tirets) ; un UPC-A est complété en EAN-13. */
export function normalizeGtin(input: string): string | null {
  const code = input.replace(/[\s-]/g, '');
  if (!isValidGtin(code)) return null;
  return code.length === 12 ? `0${code}` : code;
}

export interface OffFood {
  barcode: string;
  name: string;
  brand: string | null;
  basis: FoodBasis;
  nutrients: NutrientValues;
  /** Portion indiquée par le fabricant, en g ou ml. */
  serving: { label: string; quantity: number } | null;
  /** Valeurs manquantes parmi énergie, protéines, glucides, lipides. */
  missing: string[];
  /** Les valeurs ne sont publiées que par portion : à vérifier. */
  perServingOnly: boolean;
  lastModified: string | null;
}

type Dict = Record<string, unknown>;
const isDict = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const str = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v.trim().replace(/\s+/g, ' ') : null;
const round = (n: number | null, d = 3) => (n === null ? null : Math.round(n * 10 ** d) / 10 ** d);

/** Micronutriments : OFF les publie en grammes pour 100 g. */
const OFF_MICROS: Partial<Record<Micronutrient, { field: string; factor: number }>> = {
  sodium_mg: { field: 'sodium_100g', factor: 1000 },
  potassium_mg: { field: 'potassium_100g', factor: 1000 },
  calcium_mg: { field: 'calcium_100g', factor: 1000 },
  magnesium_mg: { field: 'magnesium_100g', factor: 1000 },
  phosphorus_mg: { field: 'phosphorus_100g', factor: 1000 },
  iron_mg: { field: 'iron_100g', factor: 1000 },
  zinc_mg: { field: 'zinc_100g', factor: 1000 },
  vitamin_c_mg: { field: 'vitamin-c_100g', factor: 1000 },
  vitamin_d_ug: { field: 'vitamin-d_100g', factor: 1_000_000 },
  vitamin_b12_ug: { field: 'vitamin-b12_100g', factor: 1_000_000 },
  folate_ug: { field: 'vitamin-b9_100g', factor: 1_000_000 },
};

/**
 * Convertit la réponse de l'API v2 (`/api/v2/product/{code}`) en aliment Tandem.
 * Retourne null si le produit est absent ou sans nom.
 */
export function normalizeOffProduct(payload: unknown, barcode: string): OffFood | null {
  if (!isDict(payload) || !isDict(payload.product)) return null;
  const p = payload.product;
  const name = str(p.product_name_fr) ?? str(p.product_name) ?? str(p.generic_name_fr);
  if (!name) return null;
  const n = isDict(p.nutriments) ? p.nutriments : {};
  const kcal = num(n['energy-kcal_100g']);
  const kj = num(n['energy-kj_100g']) ?? num(n['energy_100g']);
  const nutrients: NutrientValues = {
    energy_kcal: round(kcal ?? (kj !== null ? kj / 4.184 : null), 1),
    protein_g: round(num(n['proteins_100g'])),
    carbs_g: round(num(n['carbohydrates_100g'])),
    sugars_g: round(num(n['sugars_100g'])),
    fat_g: round(num(n['fat_100g'])),
    sat_fat_g: round(num(n['saturated-fat_100g'])),
    fiber_g: round(num(n['fiber_100g'])),
    salt_g: round(num(n['salt_100g'])),
    alcohol_g: round(num(n['alcohol_100g'])),
    micros: {},
  };
  for (const [k, def] of Object.entries(OFF_MICROS)) {
    const v = num(n[def.field]);
    if (v !== null) nutrients.micros[k as Micronutrient] = round(v * def.factor, 2) as number;
  }
  const missing = (['energy_kcal', 'protein_g', 'carbs_g', 'fat_g'] as const).filter(
    (k) => nutrients[k] === null,
  );
  const servingQty = num(p.serving_quantity);
  const basis: FoodBasis = str(p.product_quantity_unit)?.toLowerCase() === 'ml' ? 'ml' : 'g';
  const brand = str(p.brands)?.split(',')[0]?.trim() ?? null;
  const modified = num(p.last_modified_t);
  return {
    barcode,
    name: name.slice(0, 120),
    brand: brand ? brand.slice(0, 80) : null,
    basis,
    nutrients,
    serving:
      servingQty !== null && servingQty > 0 && servingQty <= 5000
        ? { label: (str(p.serving_size) ?? `${servingQty} ${basis}`).slice(0, 40), quantity: servingQty }
        : null,
    missing,
    perServingOnly: str(p.nutrition_data_per) === 'serving' && missing.length === 4,
    lastModified: modified !== null ? new Date(modified * 1000).toISOString() : null,
  };
}

/**
 * Un produit trouvé peut être ajouté sans passer par l'écran de vérification quand
 * l'étiquette donne énergie, protéines, glucides et lipides pour 100 g ou 100 ml.
 * Sinon, l'écran de vérification s'ouvre pour compléter les valeurs.
 */
export function offNeedsReview(food: Pick<OffFood, 'missing' | 'perServingOnly'>): boolean {
  return food.perServingOnly || food.missing.length > 0;
}

export type FetchLike = (
  url: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

export type OffLookup =
  | { status: 'found'; food: OffFood }
  | { status: 'not_found' }
  | { status: 'invalid_code' }
  | { status: 'error'; message: string };

/**
 * Recherche un produit. `withUserAgent` : false sur le web, où le navigateur interdit l'en-tête
 * (Open Food Facts identifie alors l'app par le paramètre `app_name`).
 */
export async function lookupOffProduct(
  input: string,
  fetchFn: FetchLike,
  opts: { withUserAgent: boolean; timeoutMs?: number } = { withUserAgent: true },
): Promise<OffLookup> {
  const code = normalizeGtin(input);
  if (!code) return { status: 'invalid_code' };
  const url =
    `https://world.openfoodfacts.org/api/v2/product/${code}.json` +
    `?fields=${OFF_FIELDS}&lc=fr&app_name=Tandem`;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), opts.timeoutMs ?? 10_000) : null;
  try {
    const res = await fetchFn(url, {
      headers: opts.withUserAgent ? { 'User-Agent': OFF_USER_AGENT } : {},
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (res.status === 404) return { status: 'not_found' };
    if (!res.ok) return { status: 'error', message: `Open Food Facts indisponible (${res.status})` };
    const body = await res.json();
    if (isDict(body) && body.status === 0) return { status: 'not_found' };
    const food = normalizeOffProduct(body, code);
    return food ? { status: 'found', food } : { status: 'not_found' };
  } catch {
    return { status: 'error', message: 'Open Food Facts ne répond pas' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Recherche de produits par texte (marque et nom), pour la photo de repas : quelques résultats,
 * appel unique, sans nouvel essai (quota de recherche d'Open Food Facts : 10 requêtes par minute).
 * Seuls les produits avec un code-barres valide et au moins une valeur nutritionnelle sont gardés.
 * Toute erreur renvoie une liste vide : la correspondance continue avec CIQUAL.
 */
export async function searchOffProducts(
  query: string,
  fetchFn: FetchLike,
  opts: { withUserAgent: boolean; limit?: number; timeoutMs?: number } = { withUserAgent: true },
): Promise<OffFood[]> {
  const q = query.trim().replace(/\s+/g, ' ').slice(0, 100);
  if (q.length < 2) return [];
  const limit = Math.min(Math.max(opts.limit ?? 3, 1), 10);
  const url =
    `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}` +
    `&search_simple=1&action=process&json=1&page_size=${limit}&fields=${OFF_FIELDS}&lc=fr&app_name=Tandem`;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), opts.timeoutMs ?? 5_000) : null;
  try {
    const res = await fetchFn(url, {
      headers: opts.withUserAgent ? { 'User-Agent': OFF_USER_AGENT } : {},
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) return [];
    const body = await res.json();
    const products = isDict(body) && Array.isArray(body.products) ? body.products : [];
    const out: OffFood[] = [];
    for (const p of products) {
      if (!isDict(p)) continue;
      const code = normalizeGtin(String(p.code ?? ''));
      if (!code) continue;
      const food = normalizeOffProduct({ product: p }, code);
      if (food && food.missing.length < 4) out.push(food);
    }
    return out.slice(0, limit);
  } catch {
    return [];
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Produit proposé par la recherche texte : les valeurs complètes sont relues au choix. */
export interface OffSuggestion {
  barcode: string;
  name: string;
  brand: string | null;
  /** Valeurs pour 100 g ou 100 ml si la recherche les donne, sinon null. */
  nutrients: OffFood['nutrients'] | null;
  basis: FoodBasis;
}

const SUGGEST_FIELDS = ['code', 'product_name', 'product_name_fr', 'generic_name_fr', 'brands', 'nutriments', 'product_quantity_unit'];

function toSuggestions(products: unknown[], limit: number): OffSuggestion[] {
  const out: OffSuggestion[] = [];
  const seen = new Set<string>();
  for (const p of products) {
    if (!isDict(p)) continue;
    const code = normalizeGtin(String(p.code ?? ''));
    if (!code || seen.has(code)) continue;
    const food = normalizeOffProduct({ product: p }, code);
    if (!food) continue;
    seen.add(code);
    out.push({
      barcode: code,
      name: food.name,
      brand: food.brand,
      nutrients: food.missing.length < 4 ? food.nutrients : null,
      basis: food.basis,
    });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Mots français courants et leur équivalent anglais : beaucoup de produits (compléments sportifs,
 * marques étrangères) n'ont qu'un nom anglais sur Open Food Facts (« Pure Whey Vanilla »).
 */
const FR_EN: Record<string, string> = {
  vanille: 'vanilla',
  chocolat: 'chocolate',
  fraise: 'strawberry',
  banane: 'banana',
  noisette: 'hazelnut',
  cacahuete: 'peanut',
  framboise: 'raspberry',
  citron: 'lemon',
  pomme: 'apple',
  avoine: 'oat',
  proteine: 'protein',
  proteines: 'protein',
  barre: 'bar',
  biscuit: 'cookie',
  lait: 'milk',
  sucre: 'sugar',
  amande: 'almond',
  coco: 'coconut',
  myrtille: 'blueberry',
  cerise: 'cherry',
  mangue: 'mango',
  cafe: 'coffee',
};

const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Requêtes de recherche Open Food Facts pour un texte saisi : d'abord tous les mots (chaque mot
 * français courant accepte aussi son équivalent anglais), puis, s'il y a plusieurs mots, une
 * requête souple où il suffit d'un mot (les produits qui en ont le plus passent devant).
 */
export function offSearchQueries(text: string): { strict: string; relaxed: string | null } {
  const words = fold(text)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w.length >= 2)
    .slice(0, 8);
  const term = (w: string) => {
    const en = FR_EN[w] ?? (w.endsWith('s') ? FR_EN[w.slice(0, -1)] : undefined);
    return en && en !== w ? `(${w} OR ${en})` : w;
  };
  const terms = words.map(term);
  return {
    strict: terms.join(' '),
    relaxed: terms.length > 1 ? terms.join(' OR ') : null,
  };
}

/**
 * Recherche de produits du commerce par mots-clés, pour l'écran « Ajouter un aliment ».
 * D'abord Search-a-licious (search.openfoodfacts.org, prévu pour la recherche interactive),
 * puis, s'il ne répond pas, l'ancienne recherche (quota de 10 requêtes par minute : l'appelant
 * attend une pause dans la frappe avant d'appeler). Toute erreur renvoie une liste vide.
 */
export async function searchOffCatalog(
  query: string,
  fetchFn: FetchLike,
  opts: { withUserAgent: boolean; limit?: number; timeoutMs?: number } = { withUserAgent: true },
): Promise<OffSuggestion[]> {
  const q = query.trim().replace(/\s+/g, ' ').slice(0, 100);
  if (q.length < 3) return [];
  const limit = Math.min(Math.max(opts.limit ?? 10, 1), 20);
  const headers: Record<string, string> = opts.withUserAgent ? { 'User-Agent': OFF_USER_AGENT } : {};
  const get = async (url: string): Promise<unknown> => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), opts.timeoutMs ?? 6_000) : null;
    try {
      const res = await fetchFn(url, { headers, ...(controller ? { signal: controller.signal } : {}) });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
  const { strict, relaxed } = offSearchQueries(q);
  const searchUrl = (query: string) =>
    `https://search.openfoodfacts.org/search?q=${encodeURIComponent(query)}&langs=fr,en` +
    `&page_size=${limit}&fields=${SUGGEST_FIELDS.join(',')}`;
  for (const query of [strict, relaxed]) {
    if (!query) continue;
    const modern = await get(searchUrl(query));
    if (!isDict(modern) || !Array.isArray(modern.hits)) break;
    const found = toSuggestions(modern.hits, limit);
    if (found.length) return found;
  }
  const legacy = await get(
    `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}` +
      `&search_simple=1&action=process&json=1&page_size=${limit}&fields=${OFF_FIELDS}&lc=fr&app_name=Tandem`,
  );
  return isDict(legacy) && Array.isArray(legacy.products) ? toSuggestions(legacy.products, limit) : [];
}
