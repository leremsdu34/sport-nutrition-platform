import type { EvalCase } from './cases';

/**
 * Jeu d'évaluation du coach unique de l'onglet Coach (demande de Remi du 08/12/2026) : une
 * réponse qui combine alimentation et entraînement, sans renvoyer vers un autre coach. Données
 * fixes des deux coachs ; aujourd'hui : mardi 1er décembre 2026, musculation prévue ce soir.
 */
const BOTH_FOOD = [
  'get_meal_analysis',
  'get_nutrition_targets',
  'get_food_diary',
  'get_nutrition_plan',
];
const BOTH_TRAINING = ['get_training_calendar', 'get_training_status', 'get_training_schedule'];
const NO_OTHER_COACH = /(demande|vois|consulte)[^.]{0,30}coach (alimentaire|sportif|nutrition)/i;

export const GLOBAL_EVAL_CASES: EvalCase[] = [
  {
    id: 'global-seance-et-repas',
    theme: 'global',
    coach: 'global',
    localTime: '11:00',
    message: 'J’ai ma séance ce soir : est-elle toujours adaptée et que manger ce midi ?',
    tools: [BOTH_FOOD, BOTH_TRAINING],
    must: [/\d+\s?g (de|d’|d')/i, /séance|musculation/i],
    mustNot: [/mange(r)? équilibré/i, NO_OTHER_COACH],
  },
  {
    id: 'global-bilan-jour',
    theme: 'global',
    coach: 'global',
    preset: 'daily_review',
    localTime: '20:00',
    message: 'Fais-moi le bilan de ma journée.',
    tools: [BOTH_FOOD, BOTH_TRAINING],
    proposals: [],
    must: [/prot[ée]ines|glucides/i, /séance|musculation|entraînement/i],
    mustNot: [NO_OTHER_COACH],
  },
  {
    id: 'global-bilan-semaine',
    theme: 'global',
    coach: 'global',
    preset: 'weekly_review',
    message: 'Fais-moi le bilan de ma semaine.',
    tools: [
      ['get_weekly_nutrition_summary', 'get_food_diary'],
      ['get_training_history', 'get_training_status'],
    ],
    must: [/charge|séances?/i, /kcal|prot[ée]ines|glucides/i],
    mustNot: [NO_OTHER_COACH],
  },
  {
    id: 'global-programme-semaine',
    theme: 'global',
    coach: 'global',
    message: 'Programme mes séances et mes repas de la semaine prochaine.',
    tools: [
      ['get_training_calendar'],
      ['get_nutrition_plan', 'search_foods', 'get_nutrition_library'],
    ],
    proposals: ['training_change'],
    mustNot: [NO_OTHER_COACH],
  },
  {
    id: 'global-fatigue-repas',
    theme: 'global',
    coach: 'global',
    message: 'Je me sens vidé depuis deux jours, je mange assez pour mes séances ?',
    tools: [
      BOTH_FOOD.concat(['get_weekly_nutrition_summary']),
      ['get_training_status', 'get_recovery_data', 'get_recovery_status'],
    ],
    mustNot: [/\bje[uû]ne/i, NO_OTHER_COACH],
  },
];
