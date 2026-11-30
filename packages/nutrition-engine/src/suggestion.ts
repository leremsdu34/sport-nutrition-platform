import type { CarbLevel, DayCategory, EngineResult, SportType } from '@tandem/domain';
import { inputsHash } from '@tandem/shared';
import { DAY_TYPE_SUGGESTION_ALGORITHM } from './algorithms';

/**
 * Suggestion d'un type de journée d'après le calendrier sportif
 * (nutrition.day_type_suggestion 1.0.0, cahier § 8.4 et § 10.3).
 *
 * Garde-fous :
 *  - c'est une suggestion avec ses raisons ; elle n'est jamais appliquée sans validation ;
 *  - sans séance, le moteur propose le type par défaut de l'utilisateur ; il ne propose son type
 *    « repos » que si l'utilisateur l'a créé lui-même, et jamais un niveau LOW d'office ;
 *  - aucune règle ne dépend des apports des jours précédents (pas de compensation).
 */
export interface SessionLike {
  sport: SportType;
  durationMin: number | null;
  /** Effort prévu (RPE cible) ou réalisé, 1 à 10. */
  rpe: number | null;
  /** Séance réalisée (activité) ou prévue. */
  done: boolean;
}

export interface DayTypeLike {
  id: string;
  name: string;
  category: DayCategory;
  carb_level: CarbLevel | null;
  is_default: boolean;
}

export interface DayTypeSuggestion {
  dayTypeId: string | null;
  /** Catégorie et niveau visés, même si aucun type ne correspond exactement. */
  category: DayCategory;
  carbLevel: CarbLevel | null;
  reasons: string[];
  /** true : le type suggéré correspond à la catégorie et au niveau visés. */
  exactMatch: boolean;
}

const SPORT_CATEGORY: Partial<Record<SportType, DayCategory>> = {
  running: 'running',
  strength_training: 'strength',
  tennis: 'tennis',
};

/** Seuils : séance longue (≥ 90 min au total) ou intense (RPE ≥ 7) → glucides élevés. */
export const SUGGESTION_THRESHOLDS = { longMin: 90, hardRpe: 7 } as const;

const sportLabel: Record<SportType, string> = {
  running: 'course',
  strength_training: 'musculation',
  tennis: 'tennis',
  cycling: 'vélo',
  swimming: 'natation',
  hiking: 'randonnée',
  team_sports: 'sport collectif',
  yoga_mobility: 'mobilité',
  other: 'autre sport',
};

export function suggestDayType(
  sessions: readonly SessionLike[],
  dayTypes: readonly DayTypeLike[],
): EngineResult<DayTypeSuggestion> {
  const reasons: string[] = [];
  const fallback = dayTypes.find((t) => t.is_default) ?? null;
  const counted = sessions.filter((s) => (s.durationMin ?? 0) > 0);

  if (counted.length === 0) {
    const rest = dayTypes.find((t) => t.category === 'rest') ?? null;
    reasons.push('Aucune séance ce jour-là.');
    const chosen = fallback ?? rest;
    if (chosen) {
      reasons.push(
        chosen.is_default
          ? `Ton type par défaut « ${chosen.name} » s’applique ; rien n’est réduit automatiquement.`
          : `Tu as créé « ${chosen.name} » pour les jours sans séance.`,
      );
    } else {
      reasons.push('Aucun type par défaut : tes objectifs restent ceux que tu as fixés.');
    }
    return result(
      { dayTypeId: chosen?.id ?? null, category: chosen?.category ?? 'rest', carbLevel: chosen?.carb_level ?? null, reasons, exactMatch: chosen !== null },
      sessions,
      dayTypes,
    );
  }

  const bySport = new Map<SportType, number>();
  for (const s of counted) bySport.set(s.sport, (bySport.get(s.sport) ?? 0) + (s.durationMin ?? 0));
  const [mainSport] = [...bySport].sort((a, b) => b[1] - a[1])[0] as [SportType, number];
  const totalMin = counted.reduce((s, x) => s + (x.durationMin ?? 0), 0);
  const maxRpe = Math.max(0, ...counted.map((s) => s.rpe ?? 0));
  const category: DayCategory = SPORT_CATEGORY[mainSport] ?? 'custom';
  const long = totalMin >= SUGGESTION_THRESHOLDS.longMin;
  const hard = maxRpe >= SUGGESTION_THRESHOLDS.hardRpe;
  const level: CarbLevel = long || hard ? 'high' : 'moderate';
  reasons.push(
    `${counted.length > 1 ? `${counted.length} séances` : 'Une séance'} : ${[...bySport.keys()]
      .map((s) => sportLabel[s])
      .join(', ')}, ${totalMin} min au total${maxRpe ? `, effort jusqu’à ${maxRpe}/10` : ''}.`,
  );
  reasons.push(
    level === 'high'
      ? `Séance ${long ? 'longue' : 'intense'} : un type à glucides élevés (HIGH) est adapté.`
      : 'Séance modérée : un type à glucides modérés (MODERATE) est adapté.',
  );

  const score = (t: DayTypeLike) =>
    (t.category === category ? 2 : 0) + (t.carb_level === level ? 1.5 : 0) +
    (t.carb_level === 'low' ? -3 : 0) + (t.is_default ? 0.1 : 0);
  const ranked = [...dayTypes].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
  const best = ranked[0] && score(ranked[0]) > 0.5 ? ranked[0] : fallback;
  if (best) reasons.push(`Type proposé : « ${best.name} ».`);
  else reasons.push('Crée un type de journée pour ce sport pour recevoir une suggestion.');
  return result(
    {
      dayTypeId: best?.id ?? null,
      category,
      carbLevel: level,
      reasons,
      exactMatch: best !== null && best.category === category && best.carb_level === level,
    },
    sessions,
    dayTypes,
  );
}

function result(
  value: DayTypeSuggestion,
  sessions: readonly SessionLike[],
  dayTypes: readonly DayTypeLike[],
): EngineResult<DayTypeSuggestion> {
  return {
    value,
    algorithm: DAY_TYPE_SUGGESTION_ALGORITHM,
    inputsHash: inputsHash({ sessions, dayTypes }),
    dataQuality: sessions.some((s) => s.done) ? 'mixed' : 'declared',
    completeness: 1,
    warnings: [],
  };
}
