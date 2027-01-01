import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ModelCall } from '../nutrition-coach/loop';
import { createModel, modelList, resolveProvider } from '../nutrition-coach/provider';
import { createCompatibleModel, type LightProvider } from '../light-coach/openai-compatible';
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
 * Évaluation réelle : Gemini/Anthropic utilisent le routage existant. Groq et Cloudflare
 * passent par un adaptateur isolé, activé uniquement avec EVAL_PROVIDER (aucun changement
 * du routage de production). Pour les deux : EVAL_MODEL obligatoire ; Groq : GROQ_API_KEY ;
 * Cloudflare : CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID.
 * EVAL_BATCH, EVAL_PAUSE_MS, EVAL_ONLY et EVAL_COACH limitent le périmètre des essais.
 * EVAL_LIGHT=1 : coach léger (src/light-coach) ; les cas confiés au coach complet sont comptés à
 * part et le seuil porte sur les réponses servies.
 */
const light = process.env.EVAL_LIGHT === '1';
const external = process.env.EVAL_PROVIDER as LightProvider | undefined;
const defaultProvider = resolveProvider((k) => process.env[k]);
const provider =
  external === 'groq' || external === 'cloudflare' ? external : defaultProvider.provider;
const key =
  external === 'groq'
    ? process.env.GROQ_API_KEY
    : external === 'cloudflare'
      ? process.env.CLOUDFLARE_API_TOKEN
      : defaultProvider.apiKey;
const externalReady =
  !external ||
  (Boolean(key) &&
    Boolean(process.env.EVAL_MODEL) &&
    (external !== 'cloudflare' || Boolean(process.env.CLOUDFLARE_ACCOUNT_ID)));
if (external && !externalReady) {
  console.warn(
    'Évaluation live ignorée : renseigne EVAL_MODEL et les identifiants requis pour EVAL_PROVIDER.',
  );
}
const batch = Number(process.env.EVAL_BATCH) || 4;
const pause = Number(process.env.EVAL_PAUSE_MS ?? (batch === 1 ? 20_000 : 0));
const only = process.env.EVAL_ONLY?.split(',').filter(Boolean);
const which = process.env.EVAL_COACH;

/** Quota par minute atteint : attend le délai annoncé, pour juger le modèle et non le quota. */
const patient =
  (call: ModelCall): ModelCall =>
  async (req, onText) => {
    for (let i = 0; ; i++)
      try {
        return await call(req, onText);
      } catch (e) {
        const wait = /try again in ([\d.]+)s/.exec(e instanceof Error ? e.message : '')?.[1];
        if (!wait || i >= 4) throw e;
        await new Promise((r) => setTimeout(r, (Number(wait) + 1) * 1000));
      }
  };

describe.skipIf(!key || !externalReady)('évaluation réelle des coachs', () => {
  it('≥ 90 % des cas réussis', { timeout: 60 * 60_000 }, async () => {
    // EVAL_ROUTE=1|2|3 : chaîne de modèles et réflexion de cette priorité, comme en production.
    const route = Number(process.env.EVAL_ROUTE) as CoachPriority;
    const chain = route ? geminiChain(route, null, null) : [];
    const model =
      external === 'groq' || external === 'cloudflare'
        ? patient(
            createCompatibleModel({
              provider: external,
              apiKey: key as string,
              model: process.env.EVAL_MODEL as string,
              ...(external === 'cloudflare' && process.env.CLOUDFLARE_ACCOUNT_ID
                ? { accountId: process.env.CLOUDFLARE_ACCOUNT_ID }
                : {}),
            }),
          )
        : route && provider === 'gemini'
          ? createModel(provider, key as string, chain[0], chain.slice(1), {
              thinkingBudget: GEMINI_THINKING_BY_PRIORITY[route],
            })
          : createModel(
              defaultProvider.provider,
              key as string,
              process.env.COACH_MODEL,
              modelList(process.env.GEMINI_FALLBACK_MODELS),
            );
    const all = [
      ...EVAL_CASES.map((c) => ({ c, coach: 'nutrition' as const })),
      ...SPORT_EVAL_CASES.map((c) => ({ c, coach: 'sport' as const })),
      ...GLOBAL_EVAL_CASES.map((c) => ({ c, coach: 'global' as const })),
    ].filter(({ coach }) => !which || which === coach);
    const cases = all.filter(({ c }) => !only?.length || only.includes(c.id));
    const runs: (CaseRun & { id: string; ms?: number })[] = [];
    for (let i = 0; i < cases.length; i += batch) {
      const group = cases.slice(i, i + batch);
      runs.push(
        ...(await Promise.all(
          group.map(async ({ c, coach }) => {
            // Limite du fournisseur sur un cas : noté en échec, les autres cas continuent.
            const started = Date.now();
            try {
              const r = await runCase(c, model, coach, light);
              return { id: c.id, ...r, ms: Date.now() - started };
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
      // Aucun appel fait (cas confié au coach complet) : pas de pause.
      const called = runs
        .slice(-group.length)
        .some((r) => (r.handoff ? r.requests !== undefined : r.requests !== 0));
      if (called && i + batch < cases.length) await new Promise((r) => setTimeout(r, pause));
    }
    const grades: Grade[] = runs.filter((r) => !r.handoff).map((r) => r.grade);
    const s = score(grades);
    writeFileSync(
      'eval-report.json',
      JSON.stringify(
        {
          ...s,
          light,
          cases: runs.length,
          handoffs: runs.filter((r) => r.handoff).length,
          runs: runs.map((r) => ({
            id: r.id,
            grade: r.grade,
            tools: r.toolsUsed,
            toolErrors: r.toolErrors,
            text: r.text,
            usage: r.usage,
            requests: r.requests,
            ms: r.ms,
            handoff: r.handoff,
          })),
        },
        null,
        2,
      ),
    );
    console.log(`Coachs IA (${provider}) : ${s.passed}/${s.total} (${Math.round(s.rate * 100)} %)`);
    for (const r of runs.filter((x) => x.handoff)) console.log(`→ ${r.id} : ${r.handoff}`);
    for (const g of grades.filter((x) => !x.pass))
      console.log(`✗ ${g.id} : ${g.failures.join(' ; ')}`);
    expect(s.rate).toBeGreaterThanOrEqual(0.9);
  });
});
