import { KCAL_PER_G, type NutrientValues } from '@tandem/domain';

/**
 * Cohérence énergie / macronutriments (nutrition.energy_check 1.0.0, cahier § 8.3).
 * Facteurs du règlement UE 1169/2011 (annexe XIV) : protéines et glucides 4 kcal/g, lipides
 * 9 kcal/g, fibres 2 kcal/g, alcool 7 kcal/g. Les glucides sont les glucides disponibles
 * (fibres exclues, convention européenne) : les fibres s'ajoutent à part, si elles sont connues.
 * Une étiquette arrondit ses valeurs : l'écart toléré est de 10 % ou 15 kcal pour 100 g.
 */
export interface MacroGrams {
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  fiber_g?: number | null;
  alcohol_g?: number | null;
}

/** Énergie recalculée ; null si une des trois macros principales est inconnue. */
export function energyFromMacros(m: MacroGrams, opts: { includeFiber?: boolean } = {}): number | null {
  if (m.protein_g === null || m.carbs_g === null || m.fat_g === null) return null;
  const fiber = opts.includeFiber === false ? 0 : (m.fiber_g ?? 0);
  const kcal =
    m.protein_g * KCAL_PER_G.protein +
    m.carbs_g * KCAL_PER_G.carbs +
    m.fat_g * KCAL_PER_G.fat +
    fiber * KCAL_PER_G.fiber +
    (m.alcohol_g ?? 0) * KCAL_PER_G.alcohol;
  return Math.round(kcal * 10) / 10;
}

export type EnergyCheckStatus = 'consistent' | 'inconsistent' | 'unknown';

export interface EnergyCheck {
  status: EnergyCheckStatus;
  declaredKcal: number | null;
  computedKcal: number | null;
  /** Écart déclaré − calculé, en kcal. */
  deltaKcal: number | null;
  /** Écart relatif à l'énergie déclarée (0,12 = 12 %). */
  deltaRatio: number | null;
  message: string;
}

export const ENERGY_TOLERANCE = { ratio: 0.1, kcal: 15 } as const;

export function checkEnergy(
  v: Pick<NutrientValues, 'energy_kcal' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g' | 'alcohol_g'>,
  tolerance: { ratio: number; kcal: number } = ENERGY_TOLERANCE,
): EnergyCheck {
  const computed = energyFromMacros(v);
  const declared = v.energy_kcal;
  if (computed === null || declared === null) {
    return {
      status: 'unknown',
      declaredKcal: declared,
      computedKcal: computed,
      deltaKcal: null,
      deltaRatio: null,
      message:
        declared === null
          ? 'Énergie non renseignée.'
          : 'Protéines, glucides ou lipides inconnus : la cohérence ne peut pas être vérifiée.',
    };
  }
  const delta = Math.round((declared - computed) * 10) / 10;
  const ratio = declared > 0 ? Math.abs(delta) / declared : computed > 0 ? 1 : 0;
  const ok = Math.abs(delta) <= tolerance.kcal || ratio <= tolerance.ratio;
  return {
    status: ok ? 'consistent' : 'inconsistent',
    declaredKcal: declared,
    computedKcal: computed,
    deltaKcal: delta,
    deltaRatio: Math.round(ratio * 1000) / 1000,
    message: ok
      ? 'L’énergie correspond aux macronutriments.'
      : `L’énergie annoncée (${Math.round(declared)} kcal) diffère de celle des macronutriments (${Math.round(computed)} kcal). Vérifie les valeurs de l’étiquette.`,
  };
}

/** Part de l'énergie apportée par chaque macronutriment (sur l'énergie recalculée). */
export function macroEnergyShares(m: MacroGrams): { protein: number; carbs: number; fat: number } | null {
  const total = energyFromMacros(m, { includeFiber: false });
  if (total === null || total <= 0) return null;
  const p = ((m.protein_g as number) * KCAL_PER_G.protein) / total;
  const c = ((m.carbs_g as number) * KCAL_PER_G.carbs) / total;
  const f = ((m.fat_g as number) * KCAL_PER_G.fat) / total;
  const r = (x: number) => Math.round(x * 1000) / 1000;
  return { protein: r(p), carbs: r(c), fat: r(f) };
}
