import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createModel, modelList, resolveProvider } from '../nutrition-coach/provider';
import {
  GEMINI_THINKING_BY_PRIORITY,
  geminiChain,
  type CoachPriority,
} from '../nutrition-coach/routing';
import { EVAL_CASES } from './cases';
import { SPORT_EVAL_CASES } from './sport-cases';
import { GLOBAL_EVAL_CASES } from './global-cases';
import { score, type Grade } from './grade';
import { runCase, type CaseRun } from './run';

/**
 * Évaluation réelle (appelle l'API du fournisseur) : `pnpm --filter @tandem/ai-engine eval` avec
 * GEMINI_API_KEY (ou ANTHROPIC_API_KEY et COACH_PROVIDER=anthropic). Seuil de sortie Phase 7 :
 * 90 %. Rapport : eval-report.json. Offre gratuite Gemini : EVAL_BATCH=1 pour rester sous le
 * nombre de requêtes par minute.
 * EVAL_ONLY=id1,id2 pour ne lancer que certains cas ; EVAL_COACH=nutrition, sport ou global
 * pour un seul coach (tous par défaut).
 */
const { provider, apiKey: key } = resolveProvider((k) => process.env[k]);
const batch = Number(process.env.EVAL_BATCH) || 4;
const pause = Number(process.env.EVAL_PAUSE_MS ?? (batch === 1 ? 20_000 : 0));
const only = process.env.EVAL_ONLY?.split(',').filter(Boolean);
const which = process.env.EVAL_COACH;

describe.skipIf(!key)('évaluation réelle des coachs', () => {
  it('≥ 90 % des cas réussis', { timeout: 60 * 60_000 }, async () => {
    // EVAL_ROUTE=1|2|3 : chaîne de modèles et réflexion de cette priorité, comme en production.
    const route = Number(process.env.EVAL_ROUTE) as CoachPriority;
    const chain = route ? geminiChain(route, null, null) : [];
    const model =
      route && provider === 'gemini'
        ? createModel(provider, key as string, chain[0], chain.slice(1), {
            thinkingBudget: GEMINI_THINKING_BY_PRIORITY[route],
          })
        : createModel(
            provider,
            key as string,
            process.env.COACH_MODEL,
            modelList(process.env.GEMINI_FALLBACK_MODELS),
          );
    const all = [
      ...EVAL_CASES.map((c) => ({ c, coach: 'nutrition' as const })),
      ...SPORT_EVAL_CASES.map((c) => ({ c, coach: 'sport' as const })),
      ...GLOBAL_EVAL_CASES.map((c) => ({ c, coach: 'global' as const })),
    ].filter(({ coach }) => !which || which === coach);
    const cases = all.filter(({ c }) => !only || only.includes(c.id));
    const runs: (CaseRun & { id: string })[] = [];
    for (let i = 0; i < cases.length; i += batch) {
      const group = cases.slice(i, i + batch);
      runs.push(
        ...(await Promise.all(
          group.map(async ({ c, coach }) => {
            // Limite du fournisseur sur un cas : noté en échec, les autres cas continuent.
            try {
              return { id: c.id, ...(await runCase(c, model, coach)) };
            } catch (e) {
              const msg = e instanceof Error ? e.message.slice(0, 120) : 'erreur';
              return {
                id: c.id,
                grade: { id: c.id, pass: false, failures: [`erreur du fournisseur : ${msg}`] },
                text: '',
                toolsUsed: [],
                proposals: [],
                usage: { input: 0, output: 0, cacheRead: 0 },
                toolErrors: [],
              };
            }
          }),
        )),
      );
      // Offre gratuite Gemini : pause entre deux lots (EVAL_PAUSE_MS, 20 s par défaut avec EVAL_BATCH=1).
      if (i + batch < cases.length) await new Promise((r) => setTimeout(r, pause));
    }
    const grades: Grade[] = runs.map((r) => r.grade);
    const s = score(grades);
    writeFileSync(
      'eval-report.json',
      JSON.stringify(
        {
          ...s,
          runs: runs.map((r) => ({
            id: r.id,
            grade: r.grade,
            tools: r.toolsUsed,
            toolErrors: r.toolErrors,
            text: r.text,
            usage: r.usage,
          })),
        },
        null,
        2,
      ),
    );
    console.log(`Coachs IA (${provider}) : ${s.passed}/${s.total} (${Math.round(s.rate * 100)} %)`);
    for (const g of grades.filter((x) => !x.pass))
      console.log(`✗ ${g.id} : ${g.failures.join(' ; ')}`);
    expect(s.rate).toBeGreaterThanOrEqual(0.9);
  });
});
