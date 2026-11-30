import {
  CORE_NUTRIENTS,
  MICRONUTRIENTS,
  emptyNutrients,
  type CoreNutrient,
  type Micronutrient,
  type NutrientValues,
} from '@tandem/domain';

/**
 * Arithmétique des valeurs nutritionnelles (algorithme nutrition.portion 1.0.0).
 * Règle : une valeur inconnue (null) n'est jamais remplacée par 0. Une somme garde la trace des
 * nutriments incomplets, pour que l'interface puisse dire « au moins ».
 */

/** Décimales conservées : énergie au dixième de kcal, masses au centième de gramme. */
const DECIMALS: Record<CoreNutrient, number> = {
  energy_kcal: 1,
  protein_g: 2,
  carbs_g: 2,
  sugars_g: 2,
  fat_g: 2,
  sat_fat_g: 2,
  fiber_g: 2,
  salt_g: 2,
  alcohol_g: 2,
};
const MICRO_DECIMALS = 3;

const round = (v: number, d: number) => {
  const f = 10 ** d;
  return Math.round((v + Number.EPSILON) * f) / f;
};

/** Valeurs d'une quantité : valeur pour 100 × grammes / 100. */
export function scaleNutrients(per100: NutrientValues, grams: number): NutrientValues {
  if (!Number.isFinite(grams) || grams < 0) throw new RangeError('quantité invalide');
  const out = emptyNutrients();
  for (const k of CORE_NUTRIENTS) {
    const v = per100[k];
    out[k] = v === null ? null : round((v * grams) / 100, DECIMALS[k]);
  }
  for (const k of MICRONUTRIENTS) {
    const v = per100.micros[k];
    if (v !== undefined) out.micros[k] = round((v * grams) / 100, MICRO_DECIMALS);
  }
  return out;
}

/** Ramène des valeurs totales à 100 g (ou 100 ml) d'un poids donné. */
export function per100From(total: NutrientValues, grams: number): NutrientValues {
  if (!(grams > 0)) throw new RangeError('poids nul');
  return scaleNutrients(total, (100 * 100) / grams);
}

export interface NutrientTotals extends NutrientValues {
  /** Nutriments dont au moins une ligne est inconnue : la somme est un minimum. */
  incomplete: CoreNutrient[];
  /** Nombre de lignes additionnées. */
  count: number;
}

export function emptyTotals(): NutrientTotals {
  return { ...emptyNutrients(), incomplete: [], count: 0 };
}

/** Somme de lignes. Un nutriment inconnu partout reste null ; inconnu en partie : `incomplete`. */
export function sumNutrients(items: readonly NutrientValues[]): NutrientTotals {
  const out = emptyTotals();
  out.count = items.length;
  for (const k of CORE_NUTRIENTS) {
    let sum: number | null = null;
    let missing = false;
    for (const it of items) {
      const v = it[k];
      if (v === null) missing = true;
      else sum = (sum ?? 0) + v;
    }
    out[k] = sum === null ? null : round(sum, DECIMALS[k]);
    if (missing && items.length > 0) out.incomplete.push(k);
  }
  for (const k of MICRONUTRIENTS) {
    let sum: number | null = null;
    for (const it of items) {
      const v = it.micros[k];
      if (v !== undefined) sum = (sum ?? 0) + v;
    }
    if (sum !== null) out.micros[k] = round(sum, MICRO_DECIMALS);
  }
  return out;
}

/** Multiplie toutes les valeurs (ex. 1,5 portion d'une recette). */
export function multiplyNutrients(v: NutrientValues, factor: number): NutrientValues {
  return scaleNutrients(v, factor * 100);
}

/** Valeurs arrondies pour l'affichage (kcal à l'unité, g au dixième). */
export function displayValue(v: number | null, key: CoreNutrient | Micronutrient): string {
  if (v === null) return '—';
  if (key === 'energy_kcal') return String(Math.round(v));
  const d = Math.abs(v) >= 10 ? 0 : 1;
  return round(v, d).toLocaleString('fr-FR', { maximumFractionDigits: d });
}
