import { SPORT_TYPES } from '@tandem/domain';
import { SESSION_TYPES, type SportToolName } from '@tandem/validation';
import {
  date,
  NUTRITION_COACH_TOOLS,
  obj,
  range,
  rationale,
  title,
  tool,
  type ToolDefinition,
} from '../nutrition-coach/tools';

/**
 * Outils du coach sportif (mêmes conventions que le coach alimentaire : mode strict, bornes
 * décrites ici et revérifiées par sportToolInputSchemas). Les étapes de séance sont « à plat »
 * (pas d'union) : le serveur les range au format de l'app.
 */
const n = (type: 'integer' | 'number' | 'string', description: string) => ({
  type: [type, 'null'],
  description,
});
const nullableEnum = (values: readonly string[], description: string) => ({
  type: ['string', 'null'],
  enum: [...values, null],
  description,
});

const stepFields = {
  duration_s: n('integer', 'Durée en secondes (10 à 14400), ou null si distance.'),
  distance_m: n('number', 'Distance en mètres, ou null si durée.'),
  pace_min_s_per_km: n(
    'integer',
    'Allure la plus rapide visée, en secondes par km (120 à 1200), ou null.',
  ),
  pace_max_s_per_km: n('integer', 'Allure la plus lente visée, en secondes par km, ou null.'),
  note: n('string', 'Consigne courte (120 caractères), ou null.'),
};
const subStep = obj({
  kind: { type: 'string', enum: ['warmup', 'run', 'recovery', 'cooldown'] },
  ...stepFields,
});
const step = obj({
  kind: {
    type: 'string',
    enum: ['warmup', 'run', 'recovery', 'cooldown', 'repeat', 'exercise'],
    description:
      'Course : warmup, run, recovery, cooldown (durée OU distance), repeat (times + steps). Musculation : exercise (exercise_id, sets, reps ou duration_s, load_kg, rest_s). Champs inutiles à null.',
  },
  ...stepFields,
  times: n('integer', 'repeat : nombre de répétitions (2 à 50).'),
  steps: {
    type: ['array', 'null'],
    items: subStep,
    description: 'repeat : étapes répétées (1 à 10).',
  },
  exercise_id: {
    type: ['string', 'null'],
    format: 'uuid',
    description: 'exercise : id de get_exercise_library.',
  },
  sets: n('integer', 'exercise : séries (1 à 20).'),
  reps: n('integer', 'exercise : répétitions par série.'),
  load_kg: n('number', 'exercise : charge en kg, ou null (poids du corps).'),
  rest_s: n('integer', 'exercise : repos entre séries, en secondes.'),
});
const sessionType = nullableEnum(
  SESSION_TYPES,
  'Course : easy, repetitions, intervals, threshold, long_run, recovery, free_run, run_walk. Musculation : traditional, circuit, hiit, hirt. Tennis : match, training, technique, physical. null pour les autres sports.',
);
const sessionProps = {
  sport: { type: 'string', enum: [...SPORT_TYPES] },
  title: n('string', 'Titre court (80 caractères), ou null.'),
  scheduled_on: date('Date de la séance (AAAA-MM-JJ), d’aujourd’hui à 12 semaines.'),
  start_time: n('string', 'Heure HH:MM, ou null.'),
  planned_duration_min: n(
    'integer',
    'Durée prévue en minutes (5 à 600). Indispensable à la charge.',
  ),
  planned_distance_m: n('number', 'Distance prévue en mètres, ou null.'),
  target_rpe: n('integer', 'Effort visé de 1 à 10 (CR-10). Indispensable à la charge.'),
  session_type: sessionType,
  steps: {
    type: 'array',
    items: step,
    description: 'Séance structurée (30 étapes au plus), ou liste vide.',
  },
  notes: n('string', 'Consignes (1000 caractères), ou null.'),
};

const shared = (name: string) => {
  const t = NUTRITION_COACH_TOOLS.find((x) => x.name === name);
  if (!t) throw new Error(`outil ${name} introuvable`);
  return t;
};

export const SPORT_COACH_TOOLS: readonly ToolDefinition[] = [
  tool(
    'get_user_profile',
    'Profil sportif : niveau, objectifs, sports pratiqués (séances par semaine, durée habituelle), jours disponibles, créneaux préférés, matériel, sensibilité à la charge, contraintes d’emploi du temps. À lire avant toute proposition.',
    obj({}),
  ),
  shared('get_coach_memory'),
  tool(
    'get_training_status',
    'État d’entraînement du jour calculé par les moteurs : état du jour (favorable, à surveiller, à ménager) et ses signaux, charge sRPE (aiguë, chronique, rapport, monotonie, variation hebdomadaire), charge des 6 dernières semaines et moyenne des 4 dernières, séances sans effort noté.',
    obj({}),
  ),
  tool(
    'get_recovery_data',
    'Données de forme des 14 derniers jours, nuit par nuit : sommeil mesuré (durée, sommeil profond et paradoxal, éveils) FC de repos, VFC (rMSSD) et pas quotidiens importés de la montre via Health Connect, avec les références personnelles calculées par le moteur (moyenne des 60 jours précédents) ; énergie, protéines et glucides notés au journal alimentaire les 3 derniers jours. Vide sans consentement santé ou sans montre connectée.',
    obj({}),
  ),
  tool(
    'get_training_calendar',
    'Séances prévues (avec id, statut, structure) et réalisées sur une période (62 jours au plus), types de journée de l’utilisateur (day_types_available : id, nom, niveau de glucides HIGH / MODERATE / LOW) et types déjà inscrits par date (day_types_planned). Indispensable pour modifier, déplacer ou annuler une séance, ou programmer les types de journée.',
    range(62),
  ),
  tool(
    'get_training_history',
    'Bilan des séances réalisées sur une période (92 jours au plus), calculé par le moteur : volume par sport, course (distance, allure moyenne, records), musculation (volume par groupe musculaire), régularité.',
    range(92),
  ),
  tool(
    'get_session_analysis',
    'Analyse des séances réalisées un jour donné, calculée par le moteur : durée, distance, allure, vitesse, FC moyenne et max, mètres par battement, cadence, dénivelé, kcal, effort noté, exercices et charges (musculation), séance prévue liée, et les 3 séances semblables précédentes (même sport et même type) avec les écarts déjà calculés. À lire pour tout avis sur une séance réalisée.',
    obj({ date: date('Date de la séance (AAAA-MM-JJ).') }),
  ),
  tool(
    'get_exercise_library',
    'Exercices disponibles (référentiel Tandem et exercices personnels) : id, nom, groupe musculaire, matériel, niveau. Seuls ces id sont acceptés dans une séance.',
    obj({}),
  ),
  tool(
    'propose_training_change',
    'Propose une modification du programme, validée par l’utilisateur avant d’être appliquée : créations (creates), modifications ou déplacements (updates : id de get_training_calendar, champs à null = inchangés), annulations (cancels : id). block: true pour un cycle de plusieurs semaines (confirmation explicite). day_types : type de journée (HIGH / MODERATE / LOW) de chaque date programmée, inscrit au plan alimentaire et dans l’agenda avec les séances. Le serveur refuse une date passée ou à plus de 12 semaines, un exercice inconnu, un type de journée inconnu ou à glucides bas un jour de séance intense ou longue. La charge ne bloque jamais : une hausse de charge hebdomadaire brutale ou une séance intense (effort 7 ou plus) aujourd’hui ou demain quand l’état du jour est « à ménager » sont acceptées, avec un avertissement sur la carte.',
    obj({
      title,
      rationale,
      block: {
        type: 'boolean',
        description: 'Les créations forment un cycle de plusieurs semaines.',
      },
      creates: {
        type: 'array',
        items: obj(sessionProps),
        description: 'Nouvelles séances (40 au plus), ou liste vide.',
      },
      updates: {
        type: 'array',
        items: obj({
          planned_session_id: {
            type: 'string',
            format: 'uuid',
            description: 'id de la séance (get_training_calendar).',
          },
          ...Object.fromEntries(
            Object.entries(sessionProps).map(([k, v]) => [
              k,
              k === 'steps'
                ? { ...v, type: ['array', 'null'], description: 'Nouvelle structure, ou null.' }
                : k === 'sport'
                  ? nullableEnum(SPORT_TYPES, 'Nouveau sport, ou null.')
                  : k === 'scheduled_on'
                    ? {
                        type: ['string', 'null'],
                        format: 'date',
                        description: 'Nouvelle date (déplacement), ou null.',
                      }
                    : v,
            ]),
          ),
        }),
        description: 'Séances modifiées (20 au plus) ; null = champ inchangé.',
      },
      cancels: {
        type: 'array',
        items: { type: 'string', format: 'uuid' },
        description: 'id des séances à annuler (20 au plus).',
      },
      day_types: {
        type: 'array',
        items: obj({
          date: date('Date (AAAA-MM-JJ), d’aujourd’hui à 12 semaines.'),
          day_type_id: {
            type: 'string',
            format: 'uuid',
            description: 'id de day_types_available (get_training_calendar).',
          },
        }),
        description:
          'Types de journée à inscrire, une entrée par date (28 au plus), ou liste vide. Une semaine programmée : une entrée pour chaque jour.',
      },
    }),
  ),
  shared('propose_memory_update'),
];

export const SPORT_PROPOSAL_TOOLS: readonly SportToolName[] = [
  'propose_training_change',
  'propose_memory_update',
];
