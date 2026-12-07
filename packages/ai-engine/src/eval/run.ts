import type { CoachStreamEvent } from '@tandem/domain';
import type { ModelCall } from '../nutrition-coach/loop';
import { runCoachTurn } from '../nutrition-coach/loop';
import { briefContext, turnContext } from '../nutrition-coach/handler';
import { createToolbox, type NewProposal } from '../nutrition-coach/toolbox';
import { createFixtureData, FIX } from '../testing/fixtures';
import { createSportFixtureData } from '../testing/sport-fixtures';
import { sportTurnContext } from '../sport-coach/handler';
import { SPORT_COACH_SYSTEM } from '../sport-coach/prompt';
import { createSportToolbox } from '../sport-coach/toolbox';
import { SPORT_COACH_TOOLS } from '../sport-coach/tools';
import type { EvalCase } from './cases';
import { gradeTurn, type Grade } from './grade';

export interface CaseRun {
  grade: Grade;
  text: string;
  toolsUsed: string[];
  proposals: NewProposal[];
  usage: { input: number; output: number; cacheRead: number };
}

/**
 * Exécute un cas sur les données fixes, avec le modèle donné (réel ou scripté). Coach sportif
 * pour les cas du jeu sportif (`coach: 'sport'`), alimentaire sinon.
 */
export async function runCase(
  c: EvalCase,
  model: ModelCall,
  coach: 'nutrition' | 'sport' = 'nutrition',
): Promise<CaseRun> {
  const proposals: NewProposal[] = [];
  const saveProposal = async (p: NewProposal) => {
    proposals.push(p);
    return `eval-${proposals.length}`;
  };
  const sport = coach === 'sport';
  const toolbox = sport
    ? createSportToolbox({
        data: createSportFixtureData(c.sportFixture),
        today: FIX.today,
        saveProposal,
      })
    : createToolbox({
        data: createFixtureData(c.fixture),
        today: FIX.today,
        localTime: c.localTime ?? null,
        saveProposal,
      });
  const events: CoachStreamEvent[] = [];
  const ctx = { screen: c.brief ? 'nutrition' : 'coach', preset: c.preset ?? null };
  const base = sport ? sportTurnContext(FIX.today, ctx) : turnContext(FIX.today, ctx);
  const r = await runCoachTurn({
    model,
    toolbox,
    ...(sport ? { system: SPORT_COACH_SYSTEM, tools: SPORT_COACH_TOOLS } : {}),
    history: [],
    userMessage: c.message,
    // Coach repas : mêmes consigne et lecture jointe d'office que l'Edge Function.
    context: c.brief
      ? `${base}\n\n${briefContext(c.brief, FIX.today, false, c.localTime ?? null)}`
      : base,
    ...(c.brief ? { prefetch: ['get_user_profile', 'get_coach_memory', 'get_meal_analysis'] } : {}),
    effort: c.preset === 'weekly_review' ? 'high' : 'medium',
    emit: (e) => events.push(e),
  });
  return {
    grade: gradeTurn(
      c,
      r,
      proposals.map((p) => p.kind),
    ),
    text: r.text,
    toolsUsed: r.toolsUsed,
    proposals,
    usage: { input: r.usage.input, output: r.usage.output, cacheRead: r.usage.cacheRead },
  };
}
