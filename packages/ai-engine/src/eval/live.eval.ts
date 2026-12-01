import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createModel, resolveProvider } from '../nutrition-coach/provider';
import { EVAL_CASES } from './cases';
import { score, type Grade } from './grade';
import { runCase, type CaseRun } from './run';

/**
 * Évaluation réelle (appelle l'API du fournisseur) : `pnpm --filter @tandem/ai-engine eval` avec
 * GEMINI_API_KEY (ou ANTHROPIC_API_KEY et COACH_PROVIDER=anthropic). Seuil de sortie Phase 7 :
 * 90 %. Rapport : eval-report.json. Offre gratuite Gemini : EVAL_BATCH=1 pour rester sous le
 * nombre de requêtes par minute.
 * EVAL_ONLY=id1,id2 pour ne lancer que certains cas.
 */
const { provider, apiKey: key } = resolveProvider((k) => process.env[k]);
const batch = Number(process.env.EVAL_BATCH) || 4;
const only = process.env.EVAL_ONLY?.split(',').filter(Boolean);

describe.skipIf(!key)('évaluation réelle du coach alimentaire', () => {
  it('≥ 90 % des cas réussis', { timeout: 60 * 60_000 }, async () => {
    const model = createModel(provider, key as string, process.env.COACH_MODEL);
    const cases = EVAL_CASES.filter((c) => !only || only.includes(c.id));
    const runs: (CaseRun & { id: string })[] = [];
    for (let i = 0; i < cases.length; i += batch) {
      const group = cases.slice(i, i + batch);
      runs.push(
        ...(await Promise.all(
          group.map(async (c) => ({ id: c.id, ...(await runCase(c, model)) })),
        )),
      );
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
            text: r.text,
            usage: r.usage,
          })),
        },
        null,
        2,
      ),
    );
    console.log(
      `Coach alimentaire (${provider}) : ${s.passed}/${s.total} (${Math.round(s.rate * 100)} %)`,
    );
    for (const g of grades.filter((x) => !x.pass))
      console.log(`✗ ${g.id} : ${g.failures.join(' ; ')}`);
    expect(s.rate).toBeGreaterThanOrEqual(0.9);
  });
});
