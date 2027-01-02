import type { CoachStreamEvent } from '@tandem/domain';
import type { ModelCall, TurnInput, TurnResult } from '../nutrition-coach/loop';
import { runCoachTurn } from '../nutrition-coach/loop';
import type { InstantAnswer } from './instant';
import type { LightPlan } from './plan';
import { HANDOFF_WORD, INSTANT_MODEL, LIGHT_COACH_SYSTEM, LIGHT_MEAL_RULES } from './prompt';
import { lightToolbox } from './tools';

export type LightOutcome =
  | { served: true; result: TurnResult }
  /** À confier au coach complet ; rien de cette réponse n'a été montré. */
  | { served: false; reason: string; result: TurnResult | null };

/** Omnivore, sans allergie déclarée, avec l'accord santé qui permet de le savoir ? */
async function plainDiet(toolbox: TurnInput['toolbox']): Promise<boolean> {
  try {
    const p = JSON.parse((await toolbox.run('get_user_profile', {})).content) as {
      health_data_consent?: boolean;
      nutrition?: { diet?: string | null };
      allergies_and_intolerances?: unknown[] | null;
    };
    return (
      p.health_data_consent === true &&
      (p.nutrition?.diet ?? 'omnivore') === 'omnivore' &&
      !p.allergies_and_intolerances?.length
    );
  } catch {
    return false;
  }
}

/** Mise en forme : virgule décimale, et aucun identifiant court (a1, r2) dans le texte. */
export const polish = (text: string): string =>
  text
    .replace(/ ?\((?:[ar]\d+)(?:, ?[ar]\d+)*\)/g, '')
    .replace(
      /(\d)\.(\d{1,2})(?=\*{0,2}[\s\u00a0\u202f]?(?:g|kg|kcal|km|h|ml|L|%)(?![\p{L}\d]))/gu,
      '$1,$2',
    );

/** Appels au modèle au plus : une recherche, un calcul ou une proposition, la réponse. */
const MAX_CALLS = 5;
/** Historique envoyé : les derniers échanges, raccourcis, pour rester sous le quota par minute. */
export const LIGHT_HISTORY = { messages: 4, chars: 1200 };

/**
 * Tour du coach léger. Le texte n'est envoyé à l'écran qu'une fois la réponse entière contrôlée :
 * une réponse en erreur, aux chiffres invérifiables, ou un modèle qui demande le relais n'est
 * jamais montrée, l'appelant passe alors au coach complet.
 */
export async function runLightTurn(
  plan: Extract<LightPlan, { kind: 'light' }>,
  input: Pick<TurnInput, 'model' | 'toolbox' | 'history' | 'userMessage' | 'context' | 'emit'>,
): Promise<LightOutcome> {
  const meal = plan.tools.length > 0;
  // Régime, allergie ou accord santé absent : composer un repas demande le coach complet.
  if (meal && !(await plainDiet(input.toolbox)))
    return { served: false, reason: 'régime ou allergies', result: null };
  let empty = true;
  const held: CoachStreamEvent[] = [];
  const model: ModelCall = async (req, onText) => {
    let text = '';
    const res = await input.model({ ...req, maxTokens: plan.maxTokens }, (delta) => {
      text += delta;
    });
    // Texte d'attente écrit avant un appel d'outil (« Je te prépare… ») : pas dans la réponse.
    if (res.stopReason !== 'tool_use') {
      empty = !text.trim();
      onText(text);
    }
    return res;
  };
  // Une réponse du coach complet coupée au milieu perd sa fin, jamais son début.
  let history = input.history
    .slice(-LIGHT_HISTORY.messages)
    .map((m) => ({ ...m, content: m.content.slice(0, LIGHT_HISTORY.chars) }));
  if (history[0]?.role === 'assistant') history = history.slice(1);
  let result: TurnResult;
  try {
    result = await runCoachTurn({
      ...input,
      history,
      model,
      emit: (e) => {
        if (e.type === 'status') input.emit(e);
        else held.push(e);
      },
      toolbox: lightToolbox(input.toolbox, meal),
      system: meal ? `${LIGHT_COACH_SYSTEM}\n\n${LIGHT_MEAL_RULES}` : LIGHT_COACH_SYSTEM,
      tools: plan.tools,
      prefetch: plan.prefetch,
      numberGuard: 'light',
      effort: 'medium',
      maxModelCalls: MAX_CALLS,
    });
  } catch (e) {
    return {
      served: false,
      reason: `fournisseur : ${e instanceof Error ? e.message.slice(0, 300) : 'erreur'}`,
      result: null,
    };
  }
  const no = (reason: string): LightOutcome => ({ served: false, reason, result });
  if (result.text.includes(HANDOFF_WORD)) return no('relais demandé');
  if (result.status !== 'complete') return no('réponse en erreur ou refusée');
  // Modèle muet : la boucle répond par un texte d'excuse, à ne pas servir.
  if (empty) return no('réponse vide');
  if (result.numberCheck.masked || !result.numberCheck.ok) {
    const bad = result.numberCheck.removed ?? result.numberCheck.unsupported;
    return no(`chiffres non vérifiables (${bad.join(', ')})`);
  }
  for (const e of held) if (e.type === 'proposal') input.emit(e);
  const text = polish(result.text);
  input.emit({ type: 'text', delta: text });
  return { served: true, result: { ...result, text } };
}

/** Réponse calculée par l'application, au format d'un tour (enregistrement et journaux). */
export function instantResult(a: InstantAnswer): TurnResult {
  return {
    status: 'complete',
    text: a.text,
    toolsUsed: a.toolsUsed,
    proposals: [],
    numberCheck: {
      ok: true,
      checked: 0,
      unsupported: [],
      version: INSTANT_MODEL,
      retried: false,
      masked: false,
    },
    usage: { input: 0, output: 0, cacheRead: 0, cacheCreation: 0, requests: 0 },
    model: INSTANT_MODEL,
  };
}
