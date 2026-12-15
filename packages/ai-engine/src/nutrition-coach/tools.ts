import { DAY_CATEGORIES, MEAL_SLOTS, MEMORY_CATEGORIES } from '@tandem/domain';
import type { CoachToolName, SportToolName } from '@tandem/validation';

/**
 * Définitions des outils du coach alimentaire, envoyées à l'API avec `strict: true` (le modèle
 * ne peut pas produire une entrée hors schéma). Les bornes numériques et les règles croisées ne
 * sont pas exprimables en mode strict : elles sont décrites ici et revérifiées par les schémas
 * Zod de @tandem/validation (coachToolInputSchemas), un test garantit que les clés concordent.
 */
export interface ToolDefinition {
  name: CoachToolName | SportToolName;
  description: string;
  input_schema: {
    type: 'object';
    properties: Record<string, unknown>;
    required: string[];
    additionalProperties: false;
  };
  strict: true;
}

export const date = (description: string) => ({ type: 'string', format: 'date', description });
export const nullable = (type: 'number' | 'integer' | 'string', description: string) => ({
  type: [type, 'null'],
  description,
});
export const obj = (properties: Record<string, unknown>) => ({
  type: 'object' as const,
  properties,
  required: Object.keys(properties),
  additionalProperties: false as const,
});

const line = obj({
  food_item_id: {
    type: ['string', 'null'],
    format: 'uuid',
    description: 'Identifiant d’aliment renvoyé par search_foods (null si recette).',
  },
  recipe_id: {
    type: ['string', 'null'],
    format: 'uuid',
    description: 'Identifiant de recette renvoyé par get_nutrition_library (null si aliment).',
  },
  grams: { type: 'number', description: 'Quantité en grammes, de 1 à 1500.' },
});
const lines = (max: number) => ({
  type: 'array',
  items: line,
  description: `De 1 à ${max} lignes ; chaque ligne a soit food_item_id soit recipe_id.`,
});
export const title = {
  type: 'string',
  description: 'Titre court de la carte (120 caractères au plus).',
};
export const rationale = {
  type: 'string',
  description: 'Pourquoi cette proposition, en 2 à 4 phrases, en citant les données consultées.',
};
const mealSlot = { type: 'string', enum: [...MEAL_SLOTS] };
const mealLabel = nullable('string', 'Nom du repas si meal_slot vaut custom, sinon null.');
export const range = (maxDays: number) =>
  obj({
    from: date('Premier jour (AAAA-MM-JJ).'),
    to: date(`Dernier jour inclus (AAAA-MM-JJ), ${maxDays} jours au plus.`),
  });

export const tool = (
  name: CoachToolName | SportToolName,
  description: string,
  input_schema: ToolDefinition['input_schema'],
): ToolDefinition => ({
  name,
  description,
  input_schema,
  strict: true,
});

export const NUTRITION_COACH_TOOLS: readonly ToolDefinition[] = [
  tool(
    'get_user_profile',
    'Profil de l’utilisateur : objectifs, sports pratiqués, préférences alimentaires (régime, repas par jour, temps de cuisine, aliments aimés et exclus), allergies et intolérances déclarées (si le consentement santé est donné). À lire avant toute proposition.',
    obj({}),
  ),
  tool(
    'get_coach_memory',
    'Éléments que l’utilisateur a accepté de garder en mémoire (préférences, habitudes, décisions), avec leur identifiant.',
    obj({}),
  ),
  tool(
    'get_nutrition_library',
    'Recettes (valeurs par part et pour 100 g calculées par le moteur), journées et repas types, types de journée avec leurs objectifs.',
    obj({}),
  ),
  tool(
    'get_training_schedule',
    'Séances réalisées et prévues sur une période (31 jours au plus) : sport, durée, intensité (RPE), statut.',
    range(31),
  ),
  tool(
    'get_nutrition_targets',
    'Objectifs d’une date (type de journée prévu ou par défaut), consommé et reste à ce stade d’après le journal, type de journée suggéré par le moteur selon les séances du jour, et body_and_needs : dernier poids, besoins estimés par le moteur (métabolisme de base, dépense hors sport, dépense des séances du jour, dépense totale) et objectifs en g/kg. À lire pour toute question de besoins, de dépense ou de g/kg.',
    obj({ date: date('Date (AAAA-MM-JJ).') }),
  ),
  tool(
    'get_meal_analysis',
    'Analyse des repas d’une journée (aujourd’hui par défaut, ou un jour passé) calculée par le moteur, à lire pour toute question sur un repas, le prochain repas ou le bilan d’une journée : type de journée et objectifs (par macro), séances du jour et du lendemain avec leur heure, leur type et leur intitulé, consommé et reste du jour ; pour chaque repas, aliments notés (identifiants, grammes, valeurs), objectif du repas (part de la journée), écart à cet objectif, émoticône du moteur et repas prévu au plan alimentaire ; dernier repas noté ; prochain repas avec sa cible recalculée sur le reste de la journée et ce que le plan prévoit ; aliments habituels de l’utilisateur (identifiants, quantité habituelle, valeurs pour 100 g).',
    obj({
      date: nullable(
        'string',
        'Jour analysé (AAAA-MM-JJ), aujourd’hui ou un jour passé ; null pour la journée dont parle l’utilisateur (aujourd’hui par défaut).',
      ),
    }),
  ),
  tool(
    'get_food_diary',
    'Journal alimentaire sur une période (14 jours au plus) : aliments saisis par repas avec leurs valeurs, totaux par repas et par jour calculés par le moteur.',
    range(14),
  ),
  tool(
    'get_weekly_nutrition_summary',
    'Bilan calculé par le moteur sur une période (31 jours au plus) : moyennes, jours proches de l’objectif, protéines atteintes, répartition par repas, glucides selon le type de journée, hydratation, faits marquants.',
    range(31),
  ),
  tool(
    'get_body_composition',
    'Poids et composition corporelle calculés par le moteur (180 derniers jours) : dernier poids et poids lissé (tendance), rythme en kg et en % par semaine, avis sur ce rythme selon l’objectif principal du profil, variation sur 28 jours, cible (poids, masse grasse, tour de taille, date) et projection, dernière composition (masse grasse, masse maigre) et mensurations. Vide sans consentement santé ou sans pesée. À lire pour un objectif de poids ou avant de proposer de changer un objectif d’énergie.',
    obj({}),
  ),
  tool(
    'get_recovery_status',
    'Récupération du jour calculée par le moteur (même calcul que la rubrique Récupération) : état du jour (bon, à surveiller, à ménager), signaux, check-in du jour et des 7 derniers jours (sommeil, fatigue, stress, courbatures), rapport de charge aigu/chronique. À lire pour adapter les repas à la fatigue, au sommeil ou à une semaine chargée.',
    obj({}),
  ),
  tool(
    'search_foods',
    'Recherche dans la base alimentaire (CIQUAL, Open Food Facts, aliments de l’utilisateur). Renvoie l’identifiant et les valeurs pour 100 g. Termes simples en français (« riz basmati », « skyr »).',
    obj({
      query: { type: 'string', description: 'Texte recherché, 2 à 80 caractères.' },
      limit: nullable('integer', 'Nombre de résultats, de 1 à 15 (8 par défaut).'),
    }),
  ),
  tool(
    'calculate_nutrition_summary',
    'Calcule avec le moteur nutritionnel les valeurs de lignes (aliments ou recettes, en grammes) et leur total. À utiliser pour tout chiffre que tu veux citer sur un repas ou une journée.',
    obj({ items: lines(40) }),
  ),
  tool(
    'create_meal_proposal',
    'Crée une carte « repas proposé » pour une date (de la veille à J+14). Le serveur recalcule les valeurs et vérifie allergies, exclusions et régime. Une fois validé par l’utilisateur, le repas est ajouté au plan de la date (pas au journal).',
    obj({
      title,
      rationale,
      date: date('Date du repas (AAAA-MM-JJ).'),
      meal_slot: mealSlot,
      meal_label: mealLabel,
      items: lines(15),
    }),
  ),
  tool(
    'create_day_template_proposal',
    'Crée une carte « journée type » (2 à 8 repas) que l’utilisateur pourra réutiliser. Le serveur recalcule les valeurs et refuse une journée sous 1200 kcal.',
    obj({
      title,
      rationale,
      name: { type: 'string', description: 'Nom de la journée type (60 caractères au plus).' },
      category: { type: 'string', enum: [...DAY_CATEGORIES] },
      notes: nullable('string', 'Conseils pratiques (préparation, horaires) ou null.'),
      meals: {
        type: 'array',
        description: 'De 2 à 8 repas.',
        items: obj({ meal_slot: mealSlot, meal_label: mealLabel, items: lines(15) }),
      },
    }),
  ),
  tool(
    'propose_target_change',
    'Propose de modifier les objectifs d’un type de journée (null = inchangé). L’utilisateur doit confirmer explicitement. Le serveur refuse une énergie sous 1200 kcal, une baisse de plus de 10 %, une baisse sur une journée de repos ou de récupération, et des macros incohérentes avec l’énergie (4 kcal/g protéines et glucides, 9 kcal/g lipides, à 2 % près).',
    obj({
      title,
      rationale,
      day_type_id: {
        type: 'string',
        format: 'uuid',
        description: 'Type de journée (get_nutrition_library).',
      },
      energy_kcal: nullable('integer', 'Nouvel objectif d’énergie (kcal) ou null.'),
      protein_g: nullable('number', 'Nouvel objectif de protéines (g) ou null.'),
      carbs_g: nullable('number', 'Nouvel objectif de glucides (g) ou null.'),
      fat_g: nullable('number', 'Nouvel objectif de lipides (g) ou null.'),
      fiber_g: nullable('number', 'Nouvel objectif de fibres (g) ou null.'),
    }),
  ),
  tool(
    'propose_memory_update',
    'Propose d’ajouter (ou de remplacer) un élément de la mémoire du coach : préférence, habitude, contrainte pratique ou décision durable exprimée par l’utilisateur. Jamais d’information médicale.',
    obj({
      category: { type: 'string', enum: [...MEMORY_CATEGORIES] },
      content: { type: 'string', description: 'Une phrase, 300 caractères au plus.' },
      replaces_id: {
        type: ['string', 'null'],
        format: 'uuid',
        description: 'Élément remplacé (get_coach_memory) ou null.',
      },
    }),
  ),
  tool(
    'get_nutrition_plan',
    'Plan alimentaire daté sur une période (14 jours au plus) : pour chaque date, type de journée (prévu ou par défaut) et objectif d’énergie, type suggéré par le moteur selon les séances, séances du calendrier, repas déjà prévus avec leurs totaux, note. À lire avant de proposer un plan.',
    range(14),
  ),
  tool(
    'propose_nutrition_plan',
    'Crée une carte « plan alimentaire » sur 1 à 14 jours (d’aujourd’hui à J+14), en lien avec le calendrier sportif. Pour chaque date : type de journée (day_type_id de get_nutrition_library, null = inchangé), repas (meals) OU journée type copiée (template_id), remplacement ou ajout aux repas déjà prévus (replace_meals), note. Le serveur recalcule les valeurs, vérifie allergies, exclusions et régime, refuse un type à glucides bas un jour de séance intense ou longue et une journée complète (3 repas ou plus) sous 1200 kcal. Validé par l’utilisateur, le plan s’inscrit dans l’app (pas dans le journal).',
    obj({
      title,
      rationale,
      days: {
        type: 'array',
        description: 'De 1 à 14 dates différentes ; 150 lignes d’aliments au plus en tout.',
        items: obj({
          date: date('Date (AAAA-MM-JJ).'),
          day_type_id: {
            type: ['string', 'null'],
            format: 'uuid',
            description:
              'Type de journée à poser (get_nutrition_library), ou null pour garder l’actuel.',
          },
          template_id: {
            type: ['string', 'null'],
            format: 'uuid',
            description:
              'Journée type à copier ce jour-là (templates de get_nutrition_library, kind day), ou null. Pas en même temps que meals.',
          },
          replace_meals: {
            type: 'boolean',
            description:
              'true : remplace les repas déjà prévus ce jour-là ; false : les repas proposés s’ajoutent.',
          },
          meals: {
            type: 'array',
            description: 'Repas du jour (0 à 8), vide si template_id ou si seul le type change.',
            items: obj({ meal_slot: mealSlot, meal_label: mealLabel, items: lines(15) }),
          },
          notes: nullable('string', 'Conseil pratique pour ce jour (1000 caractères), ou null.'),
        }),
      },
    }),
  ),
];

export const PROPOSAL_TOOLS: readonly CoachToolName[] = [
  'propose_nutrition_plan',
  'create_meal_proposal',
  'create_day_template_proposal',
  'propose_target_change',
  'propose_memory_update',
];
