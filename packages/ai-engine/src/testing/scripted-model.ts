import type { AssistantBlock, ModelCall, ModelRequest } from '../nutrition-coach/loop';

/** Une étape scriptée : appels d'outils, ou texte final (fonction des résultats déjà reçus). */
export type ScriptStep =
  | { tools: { name: string; input: unknown }[]; text?: string }
  | {
      text: string | ((results: string[]) => string);
      stop?: 'end_turn' | 'refusal' | 'max_tokens';
    };

/** Modèle déterministe pour les tests et l'évaluation en CI (aucun appel réseau). */
export function scriptedModel(
  steps: readonly ScriptStep[],
): ModelCall & { requests: ModelRequest[] } {
  let i = 0;
  let n = 0;
  const requests: ModelRequest[] = [];
  const call = (async (req, onText) => {
    requests.push({ ...req, messages: [...req.messages] });
    const step = steps[Math.min(i, steps.length - 1)] as ScriptStep;
    i += 1;
    const results = req.messages.flatMap((m) =>
      m.role === 'tool_results' ? m.results.map((r) => r.content) : [],
    );
    const blocks: AssistantBlock[] = [];
    const usage = { input: 100, output: 20, cacheRead: 0, cacheCreation: 0 };
    if ('tools' in step) {
      if (step.text) {
        onText(step.text);
        blocks.push({ type: 'text', text: step.text });
      }
      for (const t of step.tools) {
        n += 1;
        blocks.push({ type: 'tool_use', id: `toolu_${n}`, name: t.name, input: t.input });
      }
      return {
        message: { role: 'assistant', blocks, raw: null },
        stopReason: 'tool_use',
        usage,
        model: 'scripted',
      };
    }
    const text = typeof step.text === 'function' ? step.text(results) : step.text;
    onText(text);
    blocks.push({ type: 'text', text });
    return {
      message: { role: 'assistant', blocks, raw: null },
      stopReason: step.stop ?? 'end_turn',
      usage: { ...usage, output: 50, cacheRead: 80 },
      model: 'scripted',
    };
  }) as ModelCall & { requests: ModelRequest[] };
  call.requests = requests;
  return call;
}
