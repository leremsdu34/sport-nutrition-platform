import {
  KCAL_PER_G,
  type CarbLevel,
  type EngineResult,
  type EngineWarning,
  type GoalType,
} from '@tandem/domain';
import { inputsHash } from '@tandem/shared';
import { CARB_CYCLING_ALGORITHM, TARGETS_ALGORITHM } from './algorithms';
import type { DayTargets } from './aggregate';

/**
 * Objectifs nutritionnels proposés (nutrition.targets 1.0.0, cahier § 8.3) et carb cycling
 * (nutrition.carb_cycling 1.0.0). Le moteur PROPOSE : rien n'est enregistré sans validation.
 *
 * Méthode :
 *  1. énergie = dépense estimée × (1 + ajustement), ajustement borné à ±20 % ;
 *  2. jamais sous le métabolisme de base estimé (plancher de sécurité) ;
 *  3. protéines et lipides en g/kg de poids corporel, glucides par différence ;
 *  4. contrôle 4P + 4G + 9L = kcal à 2 % près (cahier § 8.3).
 */
export const ENERGY_DIRECTIONS = ['loss', 'maintain', 'gain'] as const;
export type EnergyDirection = (typeof ENERGY_DIRECTIONS)[number];

/** Paramètres par défaut, tous modifiables par l'utilisateur. */
export const TARGET_DEFAULTS = {
  adjustment: { loss: -0.15, maintain: 0, gain: 0.1 } as Record<EnergyDirection, number>,
  maxDeficit: 0.2,
  maxSurplus: 0.2,
  proteinGPerKg: { loss: 2, maintain: 1.6, gain: 1.8 } as Record<EnergyDirection, number>,
  fatGPerKg: 1,
  minFatGPerKg: 0.6,
  /** Repère ANSES pour l'adulte. */
  fiberG: 30,
  tolerance: 0.02,
} as const;

/** Direction énergétique déduite de l'objectif principal du profil. */
export function directionForGoal(goal: GoalType | null): EnergyDirection {
  if (goal === 'fat_loss') return 'loss';
  if (goal === 'muscle_gain') return 'gain';
  return 'maintain';
}

export interface TargetsInput {
  expenditureKcal: number;
  bmrKcal: number;
  bodyMassKg: number;
  direction: EnergyDirection;
  /** Ajustement choisi (−0,15 = −15 %) ; par défaut selon la direction. */
  adjustment?: number;
  proteinGPerKg?: number;
  fatGPerKg?: number;
  fiberG?: number;
}

export interface TargetsProposal extends DayTargets {
  energy_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  /** Ajustement réellement appliqué après les garde-fous. */
  appliedAdjustment: number;
  /** Explication lisible, enregistrée avec l'objectif s'il est validé. */
  rationale: string[];
}

const r0 = (v: number) => Math.round(v);
const r1 = (v: number) => Math.round(v * 10) / 10;
const pct = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)} %`;

export function proposeTargets(input: TargetsInput): EngineResult<TargetsProposal> {
  const d = TARGET_DEFAULTS;
  const warnings: EngineWarning[] = [];
  const rationale: string[] = [];
  const w = input.bodyMassKg;
  let adj = input.adjustment ?? d.adjustment[input.direction];
  if (adj < -d.maxDeficit) {
    adj = -d.maxDeficit;
    warnings.push({ code: 'deficit_capped', message: 'Déficit limité à 20 % de la dépense estimée.' });
  }
  if (adj > d.maxSurplus) adj = d.maxSurplus;
  let energy = input.expenditureKcal * (1 + adj);
  rationale.push(
    `Dépense quotidienne estimée ${r0(input.expenditureKcal)} kcal, ajustement ${pct(adj)} (${
      input.direction === 'loss' ? 'perte' : input.direction === 'gain' ? 'prise' : 'maintien'
    }).`,
  );
  if (energy < input.bmrKcal) {
    energy = input.bmrKcal;
    adj = input.bmrKcal / input.expenditureKcal - 1;
    warnings.push({
      code: 'bmr_floor',
      message: 'Objectif relevé au métabolisme de base estimé : on ne descend jamais en dessous.',
    });
    rationale.push(`Relevé au métabolisme de base estimé (${r0(input.bmrKcal)} kcal).`);
  }
  energy = r0(energy / 10) * 10;
  const protein = r0(w * (input.proteinGPerKg ?? d.proteinGPerKg[input.direction]));
  let fat = r0(w * Math.max(input.fatGPerKg ?? d.fatGPerKg, d.minFatGPerKg));
  let carbs = (energy - protein * KCAL_PER_G.protein - fat * KCAL_PER_G.fat) / KCAL_PER_G.carbs;
  if (carbs < 0) {
    fat = r0(w * d.minFatGPerKg);
    carbs = Math.max(0, (energy - protein * KCAL_PER_G.protein - fat * KCAL_PER_G.fat) / KCAL_PER_G.carbs);
    warnings.push({
      code: 'carbs_floor',
      message: 'Énergie trop basse pour ces protéines et lipides : lipides ramenés au minimum.',
    });
  }
  carbs = r0(carbs);
  rationale.push(
    `Protéines ${r1(protein / w)} g/kg, lipides ${r1(fat / w)} g/kg, glucides par différence.`,
  );
  const fiber = r0(input.fiberG ?? d.fiberG);
  const value: TargetsProposal = {
    energy_kcal: energy,
    protein_g: protein,
    carbs_g: carbs,
    fat_g: fat,
    fiber_g: fiber,
    appliedAdjustment: Math.round(adj * 1000) / 1000,
    rationale,
  };
  const check = checkTargetsConsistency(value);
  if (check.status === 'inconsistent') warnings.push({ code: 'inconsistent', message: check.message });
  return {
    value,
    algorithm: TARGETS_ALGORITHM,
    inputsHash: inputsHash(input),
    dataQuality: 'estimated',
    completeness: 1,
    warnings,
  };
}

export interface TargetsConsistency {
  status: 'consistent' | 'inconsistent' | 'partial';
  macroKcal: number | null;
  deltaKcal: number | null;
  message: string;
}

/** Vérifie 4P + 4G + 9L = kcal (les fibres ne sont pas comptées dans les objectifs). */
export function checkTargetsConsistency(
  t: Pick<DayTargets, 'energy_kcal' | 'protein_g' | 'carbs_g' | 'fat_g'>,
  tolerance: number = TARGET_DEFAULTS.tolerance,
): TargetsConsistency {
  if (t.energy_kcal === null || t.protein_g === null || t.carbs_g === null || t.fat_g === null) {
    return {
      status: 'partial',
      macroKcal: null,
      deltaKcal: null,
      message: 'Objectifs partiels : la cohérence est vérifiée quand énergie et macros sont fixées.',
    };
  }
  const macro = r0(
    t.protein_g * KCAL_PER_G.protein + t.carbs_g * KCAL_PER_G.carbs + t.fat_g * KCAL_PER_G.fat,
  );
  const delta = t.energy_kcal - macro;
  const ok = Math.abs(delta) <= Math.max(tolerance * t.energy_kcal, 10);
  return {
    status: ok ? 'consistent' : 'inconsistent',
    macroKcal: macro,
    deltaKcal: delta,
    message: ok
      ? `Macros cohérentes avec l’énergie (${macro} kcal).`
      : `Les macros apportent ${macro} kcal pour un objectif de ${t.energy_kcal} kcal (écart ${delta > 0 ? '+' : ''}${delta} kcal).`,
  };
}

/** Glucides par différence pour une énergie, des protéines et des lipides donnés. */
export function carbsByDifference(energyKcal: number, proteinG: number, fatG: number): number {
  return Math.max(0, r0((energyKcal - proteinG * KCAL_PER_G.protein - fatG * KCAL_PER_G.fat) / KCAL_PER_G.carbs));
}

/** Glucides par niveau, en g/kg (repères pour sportifs d'endurance, ajustables). */
export const CARB_LEVEL_DEFAULTS: Record<CarbLevel, number> = { low: 3, moderate: 5, high: 7 };

export interface CarbCyclingInput {
  bodyMassKg: number;
  proteinG: number;
  fatG: number;
  fiberG: number;
  gPerKg?: Partial<Record<CarbLevel, number>>;
  /** Énergie de référence : aucun niveau proposé ne descend sous ce plancher (BMR estimé). */
  floorKcal: number;
}

export interface CarbCyclingDay {
  level: CarbLevel;
  carbs_g: number;
  energy_kcal: number;
  protein_g: number;
  fat_g: number;
  fiber_g: number;
  raisedToFloor: boolean;
}

/**
 * Journées LOW / MODERATE / HIGH : protéines et lipides constants, glucides selon le niveau.
 * Le niveau d'un jour n'est jamais choisi automatiquement : l'utilisateur l'affecte (ou valide
 * une suggestion), et un jour sans séance n'est jamais abaissé d'office (cahier § 8.4).
 */
export function carbCyclingTargets(input: CarbCyclingInput): EngineResult<CarbCyclingDay[]> {
  const levels = { ...CARB_LEVEL_DEFAULTS, ...input.gPerKg };
  const warnings: EngineWarning[] = [];
  if (!(levels.low <= levels.moderate && levels.moderate <= levels.high)) {
    warnings.push({ code: 'levels_order', message: 'LOW ≤ MODERATE ≤ HIGH attendu.' });
  }
  const value = (['low', 'moderate', 'high'] as const).map((level): CarbCyclingDay => {
    let carbs = r0(levels[level] * input.bodyMassKg);
    let energy = carbs * 4 + input.proteinG * 4 + input.fatG * 9;
    let raised = false;
    if (energy < input.floorKcal) {
      carbs = r0((input.floorKcal - input.proteinG * 4 - input.fatG * 9) / 4);
      energy = carbs * 4 + input.proteinG * 4 + input.fatG * 9;
      raised = true;
    }
    return {
      level,
      carbs_g: carbs,
      energy_kcal: r0(energy / 10) * 10,
      protein_g: input.proteinG,
      fat_g: input.fatG,
      fiber_g: input.fiberG,
      raisedToFloor: raised,
    };
  });
  if (value.some((v) => v.raisedToFloor)) {
    warnings.push({
      code: 'bmr_floor',
      message: 'Un niveau a été relevé au métabolisme de base estimé.',
    });
  }
  return {
    value,
    algorithm: CARB_CYCLING_ALGORITHM,
    inputsHash: inputsHash(input),
    dataQuality: 'estimated',
    completeness: 1,
    warnings,
  };
}
