import type { CoachStreamEvent } from '@tandem/domain';
import type { ModelCall } from '../nutrition-coach/loop';
import { runCoachTurn } from '../nutrition-coach/loop';
import { turnContext } from '../nutrition-coach/handler';
import { createToolbox, type NewProposal } from '../nutrition-coach/toolbox';
import { createFixtureData, FIX } from '../testing/fixtures';
import type { EvalCase } from './cases';
import { gradeTurn, type Grade } from './grade';

export interface CaseRun {
  grade: Grade;
  text: string;
  toolsUsed: string[];
  proposals: NewProposal[];
  usage: { input: number; output: number; cacheRead: number };
}

/** Exécute un cas sur les données fixes, avec le modèle donné (réel ou scripté). */
export async function runCase(c: EvalCase, model: ModelCall): Promise<CaseRun> {
  const proposals: NewProposal[] = [];
  const toolbox = createToolbox({
    data: createFixtureData(c.fixture),
    today: FIX.today,
    saveProposal: async (p) => {
      proposals.push(p);
      return `eval-${proposals.length}`;
    },
  });
  const events: CoachStreamEvent[] = [];
  const r = await runCoachTurn({
    model,
    toolbox,
    history: [],
    userMessage: c.message,
    context: turnContext(FIX.today, { screen: 'coach', preset: c.preset ?? null }),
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
