import type { EngineWarning, SportType } from '@tandem/domain';

/**
 * Besoins énergétiques estimés (nutrition.needs 1.0.0, cahier § 8.2). Tout ici est une
 * ESTIMATION : l'interface distingue métabolisme de base estimé, dépense quotidienne estimée,
 * dépense liée à l'activité, apports enregistrés et objectif proposé.
 *
 * Méthodes (paramétrables) :
 *  - Mifflin-St Jeor (1990), par défaut ;
 *  - Harris-Benedict révisée par Roza et Shizgal (1984) ;
 *  - Katch-McArdle, seulement si la masse maigre est connue de façon fiable.
 * Sans sexe biologique renseigné, Mifflin-St Jeor et Harris-Benedict prennent la moyenne des
 * deux équations, avec un avertissement (le sexe reste facultatif, cahier § 4).
 */
export const BMR_METHODS = ['mifflin_st_jeor', 'harris_benedict', 'katch_mcardle'] as const;
export type BmrMethod = (typeof BMR_METHODS)[number];

export interface BodyInput {
  weightKg: number;
  heightCm: number | null;
  age: number | null;
  sex: 'female' | 'male' | null;
  leanMassKg?: number | null;
}

export interface BmrResult {
  kcal: number;
  method: BmrMethod;
  warnings: EngineWarning[];
}

const r0 = (v: number) => Math.round(v);

export function estimateBmr(method: BmrMethod, body: BodyInput): BmrResult {
  const { weightKg: w, heightCm: h, age: a, sex } = body;
  if (!(w >= 25 && w <= 350)) throw new RangeError('poids hors plage');
  const warnings: EngineWarning[] = [];
  if (method === 'katch_mcardle') {
    const lbm = body.leanMassKg ?? null;
    if (lbm === null || !(lbm > 10 && lbm < w)) throw new RangeError('masse maigre requise');
    return { kcal: r0(370 + 21.6 * lbm), method, warnings };
  }
  if (h === null || a === null) throw new RangeError('taille et âge requis');
  const both = (male: number, female: number) => {
    if (sex === 'male') return male;
    if (sex === 'female') return female;
    warnings.push({
      code: 'sex_unknown',
      message: 'Sexe biologique non renseigné : moyenne des équations homme et femme.',
    });
    return (male + female) / 2;
  };
  if (method === 'mifflin_st_jeor') {
    const base = 10 * w + 6.25 * h - 5 * a;
    return { kcal: r0(both(base + 5, base - 161)), method, warnings };
  }
  return {
    kcal: r0(
      both(
        88.362 + 13.397 * w + 4.799 * h - 5.677 * a,
        447.593 + 9.247 * w + 3.098 * h - 4.33 * a,
      ),
    ),
    method,
    warnings,
  };
}

/**
 * Niveau d'activité HORS séances de sport (travail, déplacements). Les séances sont ajoutées
 * à part, jour par jour, pour ne pas les compter deux fois. Repères FAO/OMS/UNU (2001).
 */
export const ACTIVITY_LEVELS = ['sedentary', 'light', 'moderate', 'active'] as const;
export type ActivityLevel = (typeof ACTIVITY_LEVELS)[number];
export const ACTIVITY_PAL: Record<ActivityLevel, number> = {
  sedentary: 1.4,
  light: 1.55,
  moderate: 1.7,
  active: 1.85,
};

/**
 * MET moyens par sport (Compendium of Physical Activities, Ainsworth 2011). Course : MET ≈ vitesse
 * en km/h si la distance est connue. Dépense nette = (MET − 1) × poids × heures (le métabolisme
 * de repos est déjà compté dans la dépense quotidienne).
 */
export const SPORT_MET: Record<SportType, number> = {
  running: 9.8,
  strength_training: 5,
  tennis: 7.3,
  cycling: 7.5,
  swimming: 7,
  hiking: 6,
  team_sports: 7,
  yoga_mobility: 2.5,
  other: 5,
};

export interface SessionEnergyInput {
  sport: SportType;
  durationMin: number;
  distanceM?: number | null;
}

export function sessionEnergy(s: SessionEnergyInput, weightKg: number): number {
  if (!(s.durationMin > 0)) return 0;
  let met = SPORT_MET[s.sport];
  if (s.sport === 'running' && s.distanceM && s.distanceM > 0) {
    const kmh = s.distanceM / 1000 / (s.durationMin / 60);
    met = Math.min(19, Math.max(6, kmh));
  }
  return r0((met - 1) * weightKg * (s.durationMin / 60));
}

export interface DailyExpenditure {
  bmrKcal: number;
  /** BMR × niveau d'activité hors sport. */
  baseKcal: number;
  /** Dépense estimée des séances du jour. */
  activityKcal: number;
  totalKcal: number;
}

export function dailyExpenditure(
  bmrKcal: number,
  level: ActivityLevel,
  sessions: readonly SessionEnergyInput[],
  weightKg: number,
): DailyExpenditure {
  const base = r0(bmrKcal * ACTIVITY_PAL[level]);
  const activity = sessions.reduce((s, x) => s + sessionEnergy(x, weightKg), 0);
  return { bmrKcal, baseKcal: base, activityKcal: activity, totalKcal: base + activity };
}
