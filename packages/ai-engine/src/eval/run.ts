import type { CoachStreamEvent } from '@tandem/domain';
import type { CoachToolbox, ModelCall } from '../nutrition-coach/loop';
import { runCoachTurn } from '../nutrition-coach/loop';
import {
  briefContext,
  dayFocusContext,
  NUTRITION_WITH_TRAINING_TOOLS,
  turnContext,
} from '../nutrition-coach/handler';
import { NUTRITION_COACH_SYSTEM } from '../nutrition-coach/prompt';
import { createToolbox, type NewProposal } from '../nutrition-coach/toolbox';
import {
  combineToolboxes,
  NUTRITION_TOOLS_FOR_SPORT,
  TRAINING_TOOLS_FOR_NUTRITION,
} from '../cross-coach';
import { createFixtureData, FIX } from '../testing/fixtures';
import { createSportFixtureData } from '../testing/sport-fixtures';
import { SPORT_WITH_NUTRITION_TOOLS, sportTurnContext } from '../sport-coach/handler';
import { SPORT_COACH_SYSTEM } from '../sport-coach/prompt';
import { createSportToolbox } from '../sport-coach/toolbox';
import {
  GLOBAL_COACH_TOOLS,
  GLOBAL_MAX_MODEL_CALLS,
  globalToolbox,
  globalTurnContext,
} from '../global-coach/handler';
import { GLOBAL_COACH_SYSTEM } from '../global-coach/prompt';
import { lightPlan } from '../light-coach/plan';
import { instantAnswer } from '../light-coach/instant';
import { instantResult, runLightTurn } from '../light-coach/turn';
import type { EvalCase } from './cases';
import { gradeTurn, type Grade } from './grade';

export type EvalCoach = 'nutrition' | 'sport' | 'global';

export interface CaseRun {
  grade: Grade;
  text: string;
  toolsUsed: string[];
  proposals: NewProposal[];
  usage: { input: number; output: number; cacheRead: number };
  /** Appels d'outils refusés (nom et début du message), pour le diagnostic. */
  toolErrors: string[];
  /** Coach léger : motif du relais au coach complet (réponse non servie), sinon absent. */
  handoff?: string;
  requests?: number;
}

/**
 * Exécute un cas sur les données fixes, avec le modèle donné (réel ou scripté), comme l'Edge
 * Function du coach : même prompt, mêmes outils (y compris ceux empruntés à l'autre coach),
 * mêmes lectures d'office et même contexte du tour.
 */
export async function runCase(
  c: EvalCase,
  model: ModelCall,
  coach: EvalCoach = c.coach ?? 'nutrition',
  /** Coach léger : données choisies par l'application, prompt court. */
  light = false,
): Promise<CaseRun> {
  const proposals: NewProposal[] = [];
  const saveProposal = async (p: NewProposal) => {
    proposals.push(p);
    return `eval-${proposals.length}`;
  };
  const food = () =>
    createToolbox({
      data: createFixtureData(c.fixture),
      today: FIX.today,
      localTime: c.localTime ?? null,
      focusDate: c.day ?? null,
      saveProposal,
    });
  const sport = () =>
    createSportToolbox({
      data: createSportFixtureData(c.sportFixture),
      today: FIX.today,
      saveProposal,
    });
  const screen = c.screen ?? (c.brief ? 'nutrition' : 'coach');
  const ctx = { screen, preset: c.preset ?? null, ...(c.day ? { day: c.day } : {}) };
  let toolbox: CoachToolbox;
  let system: string;
  let tools;
  let base: string;
  let prefetch = ['get_user_profile', 'get_coach_memory'];
  if (coach === 'sport') {
    toolbox = combineToolboxes(sport(), food, NUTRITION_TOOLS_FOR_SPORT);
    system = SPORT_COACH_SYSTEM;
    tools = SPORT_WITH_NUTRITION_TOOLS;
    base = sportTurnContext(FIX.today, ctx);
    prefetch = [...prefetch, 'get_training_status'];
  } else if (coach === 'global') {
    toolbox = globalToolbox(food(), sport);
    system = GLOBAL_COACH_SYSTEM;
    tools = GLOBAL_COACH_TOOLS;
    base = globalTurnContext(FIX.today, ctx);
  } else {
    toolbox = combineToolboxes(food(), sport, TRAINING_TOOLS_FOR_NUTRITION);
    system = NUTRITION_COACH_SYSTEM;
    tools = NUTRITION_WITH_TRAINING_TOOLS;
    base = turnContext(FIX.today, ctx);
  }
  // Refus des outils gardés pour le rapport (diagnostic d'un tour qui n'aboutit pas).
  const toolErrors: string[] = [];
  const inner = toolbox;
  toolbox = {
    label: (n) => inner.label(n),
    async run(n, input) {
      const out = await inner.run(n, input);
      if (out.isError) toolErrors.push(`${n} : ${out.content.slice(0, 300)}`);
      return out;
    },
  };
  const dayReview = c.preset === 'daily_review' && screen === 'nutrition';
  // Coach repas, bilan d'une journée ou jour passé : analyse des repas jointe d'office.
  if (c.brief || dayReview || c.day) prefetch = [...prefetch, 'get_meal_analysis'];
  const context = [
    base,
    c.day && !dayReview ? dayFocusContext(c.day, FIX.today) : '',
    c.brief ? briefContext(c.brief, FIX.today, false, c.localTime ?? null) : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  if (light) {
    const handoff = (reason: string): CaseRun => ({
      grade: { id: c.id, pass: false, failures: [`relais : ${reason}`] },
      text: '',
      toolsUsed: [],
      proposals: [],
      usage: { input: 0, output: 0, cacheRead: 0 },
      toolErrors,
      handoff: reason,
    });
    const both = globalToolbox(food(), sport);
    const instant = c.preset || c.day ? null : await instantAnswer(c.message, FIX.today, both);
    if (instant) {
      const r = instantResult(instant);
      return {
        grade: gradeTurn(c, r, []),
        text: r.text,
        toolsUsed: r.toolsUsed,
        proposals: [],
        usage: { input: 0, output: 0, cacheRead: 0 },
        toolErrors: [],
        requests: 0,
      };
    }
    // Comme dans la fonction serveur : boutons et synthèses automatiques au coach complet.
    if (c.preset || c.brief) return handoff('analysis');
    const plan = lightPlan({
      message: c.message,
      today: FIX.today,
      day: c.day ?? null,
    });
    if (plan.kind === 'handoff') return handoff(plan.reason);
    const o = await runLightTurn(plan, {
      model,
      toolbox: {
        label: (n) => both.label(n),
        async run(n, input) {
          const out = await both.run(n, input);
          if (out.isError) toolErrors.push(`${n} : ${out.content.slice(0, 300)}`);
          return out;
        },
      },
      history: [],
      userMessage: c.message,
      context: [
        globalTurnContext(FIX.today, { screen }),
        c.localTime ? `Heure locale : ${c.localTime}.` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      emit: () => undefined,
    });
    const u = o.result?.usage;
    const common = {
      text: o.result?.text ?? '',
      toolsUsed: o.result?.toolsUsed ?? [],
      proposals,
      usage: { input: u?.input ?? 0, output: u?.output ?? 0, cacheRead: u?.cacheRead ?? 0 },
      requests: u?.requests ?? 0,
      toolErrors,
    };
    if (!o.served) return { ...handoff(o.reason), ...common };
    return {
      ...common,
      grade: gradeTurn(
        c,
        o.result,
        proposals.map((p) => p.kind),
      ),
    };
  }
  const events: CoachStreamEvent[] = [];
  const r = await runCoachTurn({
    model,
    toolbox,
    system,
    tools,
    ...(coach === 'sport' ? { numberGuard: 'sport' as const } : {}),
    sessionTools:
      coach === 'global'
        ? ['propose_training_change', 'get_training_history', 'get_training_calendar']
        : coach === 'nutrition'
          ? ['propose_training_change']
          : [],
    history: [],
    userMessage: c.message,
    context,
    prefetch,
    effort: c.preset === 'weekly_review' ? 'high' : 'medium',
    ...(coach === 'global' ? { maxModelCalls: GLOBAL_MAX_MODEL_CALLS } : {}),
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
    toolErrors,
  };
}
