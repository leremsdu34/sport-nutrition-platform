import type { CoachToolbox, ModelCall, TurnInput, TurnResult } from '../nutrition-coach/loop';
import { runCoachTurn } from '../nutrition-coach/loop';
import type { LightPlan } from './plan';
import { HANDOFF_WORD, LIGHT_COACH_SYSTEM, LIGHT_MEAL_RULES } from './prompt';

/** Clés sans intérêt pour une réponse en lecture (identifiants techniques, versions). */
const NOISE = new Set(['algorithm', 'algorithms', 'incomplete', 'ratio_pct', 'from_plan']);
const IDS = /(^|_)id$/;

/** Résultat d'outil allégé : sans valeurs nulles ni clés techniques (identifiants si demandé). */
export function compactJson(content: string, keepIds: boolean): string {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== 'object') return v;
    return Object.fromEntries(
      Object.entries(v)
        .filter(([k, x]) => x !== null && !NOISE.has(k) && (keepIds || !IDS.test(k)))
        .map(([k, x]) => [k, walk(x)]),
    );
  };
  try {
    return JSON.stringify(walk(JSON.parse(content)));
  } catch {
    return content;
  }
}

function compactToolbox(inner: CoachToolbox, keepIds: boolean): CoachToolbox {
  return {
    label: (n) => inner.label(n),
    async run(n, input) {
      const out = await inner.run(n, input);
      return { ...out, content: compactJson(out.content, keepIds) };
    },
  };
}

export type LightOutcome =
  | { served: true; result: TurnResult }
  /** À confier au coach complet ; rien de cette réponse ne doit être montré. */
  | { served: false; reason: string; result: TurnResult | null };

/** Appels au modèle au plus : une recherche, un calcul ou une proposition, la réponse. */
const MAX_CALLS = 5;

/**
 * Tour du coach léger. Une réponse en erreur, aux chiffres invérifiables, ou un modèle qui
 * demande le relais n'est jamais servie : l'appelant passe alors au coach complet.
 */
export async function runLightTurn(
  plan: Extract<LightPlan, { kind: 'light' }>,
  input: Pick<TurnInput, 'model' | 'toolbox' | 'history' | 'userMessage' | 'context' | 'emit'>,
): Promise<LightOutcome> {
  const meal = plan.tools.length > 0;
  let empty = true;
  const model: ModelCall = (req, onText) => {
    empty = true;
    return input.model({ ...req, maxTokens: plan.maxTokens }, (delta) => {
      if (delta.trim()) empty = false;
      onText(delta);
    });
  };
  let result: TurnResult;
  try {
    result = await runCoachTurn({
      ...input,
      model,
      toolbox: compactToolbox(input.toolbox, meal),
      system: meal ? `${LIGHT_COACH_SYSTEM}\n\n${LIGHT_MEAL_RULES}` : LIGHT_COACH_SYSTEM,
      tools: plan.tools,
      prefetch: plan.prefetch,
      ...(plan.topic === 'training' ? { numberGuard: 'sport' as const } : {}),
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
  if (result.text.includes(HANDOFF_WORD))
    return { served: false, reason: 'relais demandé', result };
  if (result.status === 'error') return { served: false, reason: 'réponse en erreur', result };
  // Modèle muet : la boucle répond par un texte d'excuse, à ne pas servir.
  if (empty) return { served: false, reason: 'réponse vide', result };
  if (result.numberCheck.masked || !result.numberCheck.ok)
    return { served: false, reason: 'chiffres non vérifiables', result };
  return { served: true, result };
}
