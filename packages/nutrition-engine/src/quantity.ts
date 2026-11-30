import type { EngineWarning, FoodBasis, QuantityUnit } from '@tandem/domain';

/**
 * Conversion d'une saisie en quantité de référence (nutrition.portion 1.0.0).
 * La quantité retournée est dans l'unité de base de l'aliment : grammes si ses valeurs sont
 * « pour 100 g », millilitres si elles sont « pour 100 ml ». Le champ `grams` des tables porte
 * cette quantité.
 */
export interface QuantityInput {
  quantity: number;
  unit: QuantityUnit;
  basis: FoodBasis;
  /** Masse volumique connue (g/ml) ; sans elle, 1 ml ≈ 1 g avec un avertissement. */
  densityGPerMl?: number | null;
  /** Poids d'une portion nommée, dans l'unité de base. */
  portionGrams?: number | null;
  /** Poids d'une part de recette, en grammes. */
  servingGrams?: number | null;
}

export interface ResolvedQuantity {
  grams: number;
  warnings: EngineWarning[];
}

const round1 = (v: number) => Math.round((v + Number.EPSILON) * 10) / 10;

export function resolveQuantity(input: QuantityInput): ResolvedQuantity {
  const { quantity, unit, basis } = input;
  if (!Number.isFinite(quantity) || quantity <= 0) throw new RangeError('quantité invalide');
  const warnings: EngineWarning[] = [];
  const density = input.densityGPerMl ?? null;
  let grams: number;
  switch (unit) {
    case 'g':
    case 'ml': {
      if (unit === basis) {
        grams = quantity;
      } else if (density !== null && density > 0) {
        grams = unit === 'ml' ? quantity * density : quantity / density;
      } else {
        grams = quantity;
        warnings.push({
          code: 'density_assumed',
          message: 'Masse volumique inconnue : 1 ml compté comme 1 g.',
        });
      }
      break;
    }
    case 'portion': {
      const p = input.portionGrams ?? null;
      if (p === null || !(p > 0)) throw new RangeError('portion sans poids');
      grams = quantity * p;
      break;
    }
    case 'serving': {
      const s = input.servingGrams ?? null;
      if (s === null || !(s > 0)) throw new RangeError('part de recette sans poids');
      grams = quantity * s;
      break;
    }
  }
  return { grams: round1(grams), warnings };
}
