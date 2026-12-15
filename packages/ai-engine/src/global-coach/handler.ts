import type { CoachMessageRequest } from '@tandem/validation';
import { pickTools } from '../cross-coach';
import {
  createCoachHandler,
  DAY_BRIEF_PREFETCH,
  type CoachHandlerDeps,
} from '../nutrition-coach/handler';
import type { CoachToolbox } from '../nutrition-coach/loop';
import { createSupabaseCoachData } from '../nutrition-coach/data';
import { createToolbox, type ToolOutcome } from '../nutrition-coach/toolbox';
import { NUTRITION_COACH_TOOLS, type ToolDefinition } from '../nutrition-coach/tools';
import { createSupabaseSportData } from '../sport-coach/data';
import { createSportToolbox } from '../sport-coach/toolbox';
import { SPORT_COACH_TOOLS } from '../sport-coach/tools';
import { GLOBAL_COACH_SYSTEM, GLOBAL_PROMPT } from './prompt';

/**
 * Coach unique de l'onglet Coach (demande de Remi du 08/12/2026) : alimentation et
 * entraînement réunis, sans avoir à choisir entre deux coachs. Il a tous les outils des deux
 * coachs, avec le même code serveur et les mêmes contrôles : ceux du coach alimentaire, plus
 * ceux du programme sportif ci-dessous. Le profil réunit les deux lectures.
 */
export const TRAINING_TOOLS_FOR_GLOBAL = [
  'get_training_status',
  'get_recovery_data',
  'get_training_calendar',
  'get_training_history',
  'get_session_analysis',
  'get_exercise_library',
  'propose_training_change',
] as const;

const PROFILE_DESCRIPTION =
  'Profil de l’utilisateur : objectifs, niveau et sports pratiqués (séances par semaine, durée habituelle), jours disponibles, créneaux préférés, matériel, préférences alimentaires (régime, repas par jour, temps de cuisine, aliments aimés et exclus), allergies et intolérances déclarées (si le consentement santé est donné). À lire avant toute proposition.';

export const GLOBAL_COACH_TOOLS: readonly ToolDefinition[] = [
  ...NUTRITION_COACH_TOOLS.map((t) =>
    t.name === 'get_user_profile' ? { ...t, description: PROFILE_DESCRIPTION } : t,
  ),
  ...pickTools(SPORT_COACH_TOOLS, TRAINING_TOOLS_FOR_GLOBAL),
];

/** Appels au modèle au plus par tour du coach unique (séances et repas dans le même tour). */
export const GLOBAL_MAX_MODEL_CALLS = 14;

const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

/** Contexte volatil du tour du coach unique. */
export function globalTurnContext(
  today: string,
  req: Pick<CoachMessageRequest, 'screen' | 'preset' | 'day'>,
): string {
  const d = new Date(`${today}T12:00:00Z`);
  const lines = [
    `Aujourd’hui : ${WEEKDAYS[d.getUTCDay()]} ${today} (date locale de l’utilisateur).`,
  ];
  if (req.screen) lines.push(`L’utilisateur écrit depuis l’écran « ${req.screen} ».`);
  if (req.preset === 'daily_review') {
    lines.push(
      'Bilan du jour demandé : get_meal_analysis (repas, objectifs, type de journée, séances avec leur heure), get_training_status et get_recovery_data sont déjà lus ; lis get_training_calendar seulement s’il te manque une séance. Relie les repas à la séance du jour (glucides avant, protéines et glucides après) et dis si la séance reste adaptée à la récupération ; termine par une piste concrète pour le prochain repas (aliments et grammes) et une pour la prochaine séance.',
    );
  } else if (req.preset === 'weekly_review') {
    lines.push(
      'Bilan de la semaine demandé : lis get_weekly_nutrition_summary et get_training_history sur les 7 derniers jours, get_training_status, puis get_training_calendar sur les 7 prochains. Résume en quelques points la régularité et le volume de l’entraînement, ce que disent les données des séances (allure, FC), l’alimentation par rapport aux objectifs et aux séances (glucides les jours intenses, protéines), puis une piste pour l’alimentation et une pour l’entraînement. Propose un changement seulement si les données le justifient.',
    );
  }
  return lines.join('\n');
}

/** Profil réuni : celui du coach alimentaire, complété par les champs du profil sportif. */
export function mergeProfiles(nutrition: ToolOutcome, sport: ToolOutcome): ToolOutcome {
  if (nutrition.isError) return nutrition;
  if (sport.isError) return nutrition;
  try {
    const n = JSON.parse(nutrition.content) as Record<string, unknown>;
    const s = JSON.parse(sport.content) as Record<string, unknown>;
    return { isError: false, content: JSON.stringify({ ...s, ...n }) };
  } catch {
    return nutrition;
  }
}

/**
 * Boîte à outils du coach unique : celle du coach alimentaire, plus les outils du programme
 * sportif (boîte créée au premier appel) ; le profil réunit les deux lectures.
 */
export function globalToolbox(food: CoachToolbox, sportBox: () => CoachToolbox): CoachToolbox {
  let sport: CoachToolbox | null = null;
  const training = () => (sport ??= sportBox());
  const borrowed = new Set<string>(TRAINING_TOOLS_FOR_GLOBAL);
  return {
    label: (name) => (borrowed.has(name) ? training().label(name) : food.label(name)),
    async run(name, input) {
      if (borrowed.has(name)) return training().run(name, input);
      if (name === 'get_user_profile') {
        const [n, s] = await Promise.all([food.run(name, input), training().run(name, input)]);
        return mergeProfiles(n, s);
      }
      return food.run(name, input);
    },
  };
}

/** Requête HTTP du coach unique (Edge Function coach-global). */
export function createGlobalCoachHandler(deps: CoachHandlerDeps) {
  return createCoachHandler(deps, {
    kind: 'global',
    prompt: GLOBAL_PROMPT,
    system: GLOBAL_COACH_SYSTEM,
    tools: GLOBAL_COACH_TOOLS,
    createToolbox: ({ client, userId, today, localTime, focusDate, saveProposal }) =>
      globalToolbox(
        createToolbox({
          data: (deps.createData ?? createSupabaseCoachData)(client, userId),
          today,
          localTime,
          focusDate,
          saveProposal,
        }),
        () =>
          createSportToolbox({
            data: (deps.createSportData ?? createSupabaseSportData)(client, userId),
            today,
            saveProposal,
          }),
      ),
    context: globalTurnContext,
    // Recommandations de séance (durées, allures, séries) exemptées dès qu'on parle entraînement.
    sessionTools: [
      'propose_training_change',
      'get_training_history',
      'get_training_calendar',
      'get_session_analysis',
    ],
    prefetch: ['get_user_profile', 'get_coach_memory'],
    // Bilan du jour (bouton ou synthèse de l'Accueil) : forme, charge et repas lus d'avance.
    reviewPrefetch: DAY_BRIEF_PREFETCH,
    // Séances et repas de la semaine dans le même tour : deux cartes, plus de lectures.
    maxModelCalls: GLOBAL_MAX_MODEL_CALLS,
  });
}
