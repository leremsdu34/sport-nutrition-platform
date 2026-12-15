import type { CoachMessageRequest } from '@tandem/validation';
import { createCoachHandler, type CoachHandlerDeps } from '../nutrition-coach/handler';
import { combineToolboxes, NUTRITION_TOOLS_FOR_SPORT, pickTools } from '../cross-coach';
import { createSupabaseCoachData } from '../nutrition-coach/data';
import { createToolbox } from '../nutrition-coach/toolbox';
import { NUTRITION_COACH_TOOLS, type ToolDefinition } from '../nutrition-coach/tools';
import { createSupabaseSportData } from './data';
import { SPORT_COACH_SYSTEM, SPORT_PROMPT } from './prompt';
import { createSportToolbox } from './toolbox';
import { SPORT_COACH_TOOLS } from './tools';

const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

/** Contexte volatil du tour du coach sportif. */
export function sportTurnContext(
  today: string,
  req: Pick<CoachMessageRequest, 'screen' | 'preset'>,
): string {
  const d = new Date(`${today}T12:00:00Z`);
  const lines = [
    `Aujourd’hui : ${WEEKDAYS[d.getUTCDay()]} ${today} (date locale de l’utilisateur).`,
  ];
  if (req.screen) lines.push(`L’utilisateur écrit depuis l’écran « ${req.screen} ».`);
  if (req.preset === 'daily_review') {
    lines.push(
      'Point du jour demandé : lis l’état d’entraînement et la séance prévue aujourd’hui, puis dis en quelques points si elle reste adaptée et, sinon, propose de l’ajuster.',
    );
  } else if (req.preset === 'weekly_review') {
    lines.push(
      'Bilan de la semaine demandé : lis l’état d’entraînement, l’historique des 7 derniers jours et le calendrier des 7 prochains ; résume la régularité, le volume, ce que disent les données des séances (allure, FC, distance) et l’adéquation prévu / réalisé, puis une à deux pistes. Propose un changement de programme seulement si les données le justifient.',
    );
  }
  return lines.join('\n');
}

/** Outils du coach sportif, plus ceux du plan alimentaire. */
export const SPORT_WITH_NUTRITION_TOOLS: readonly ToolDefinition[] = [
  ...SPORT_COACH_TOOLS,
  ...pickTools(NUTRITION_COACH_TOOLS, NUTRITION_TOOLS_FOR_SPORT),
];

/** Requête HTTP du coach sportif (Edge Function coach-sport). */
export function createSportCoachHandler(deps: CoachHandlerDeps) {
  return createCoachHandler(deps, {
    kind: 'sport',
    prompt: SPORT_PROMPT,
    system: SPORT_COACH_SYSTEM,
    tools: SPORT_WITH_NUTRITION_TOOLS,
    // Le coach sportif prépare aussi les repas assortis au programme (outils du coach alimentaire).
    createToolbox: ({ client, userId, today, localTime, focusDate, saveProposal }) =>
      combineToolboxes(
        createSportToolbox({
          data: (deps.createSportData ?? createSupabaseSportData)(client, userId),
          today,
          saveProposal,
        }),
        () =>
          createToolbox({
            data: (deps.createData ?? createSupabaseCoachData)(client, userId),
            today,
            localTime,
            focusDate,
            saveProposal,
          }),
        NUTRITION_TOOLS_FOR_SPORT,
      ),
    context: sportTurnContext,
    numberGuard: 'sport',
    prefetch: ['get_user_profile', 'get_coach_memory', 'get_training_status'],
  });
}
