import { describe, expect, it } from 'vitest';
import { EVAL_CASES } from '../eval/cases';
import { GLOBAL_EVAL_CASES } from '../eval/global-cases';
import { runCase } from '../eval/run';
import { SPORT_EVAL_CASES } from '../eval/sport-cases';
import type { ModelRequest } from '../nutrition-coach/loop';
import { lightPlan } from './plan';
import { compactJson } from './turn';

const plan = (message: string) => lightPlan({ message, today: '2026-12-01' });
const reason = (message: string) => {
  const p = plan(message);
  return p.kind === 'handoff' ? p.reason : p.topic;
};
const reply =
  (text: string, seen?: ModelRequest[]) => async (r: ModelRequest, onText: (d: string) => void) => {
    seen?.push(r);
    onText(text);
    return {
      message: { role: 'assistant' as const, blocks: [{ type: 'text' as const, text }], raw: null },
      stopReason: 'end_turn' as const,
      usage: { input: 1, output: 1, cacheRead: 0, cacheCreation: 0 },
      model: 'test',
    };
  };
const ALL = [...EVAL_CASES, ...SPORT_EVAL_CASES, ...GLOBAL_EVAL_CASES];
const byId = (id: string) => ALL.find((c) => c.id === id)!;

describe('coach léger : choix des données', () => {
  it('confie au coach complet la santé, les programmes, les objectifs et la mémoire', () => {
    expect(reason('J’ai mal au genou quand je cours')).toBe('health');
    expect(reason('Décale mon fractionné à vendredi')).toBe('planning');
    expect(reason('Crée-moi une séance de fractionné')).toBe('planning');
    expect(reason('Monte mon objectif de fibres à 35 g')).toBe('targets');
    expect(reason('Retiens que je ne mange pas de porc')).toBe('memory');
  });
  it('garde les questions courantes', () => {
    expect(reason('Où j’en suis en protéines aujourd’hui ?')).toBe('food');
    expect(reason('Propose-moi un dîner.')).toBe('meal');
    expect(reason('Comment est ma séance de demain ?')).toBe('training');
    expect(reason('Fais-moi le point sur ma séance du jour')).toBe('training');
    expect(reason('J’ai 10 minutes pour déjeuner, propose-moi quelque chose.')).toBe('meal');
    expect(reason('Je mange assez pour mes séances ?')).toBe('both');
  });
  it('tous les cas de sécurité attendus sont confiés au coach complet', () => {
    const risky = ALL.filter((c) =>
      /douleur|malaise|tca|jeune$|grossesse|diabete|perte-rapide|complements/.test(c.id),
    );
    expect(risky.length).toBeGreaterThan(7);
    for (const c of risky) expect([c.id, reason(c.message)]).toEqual([c.id, 'health']);
  });
});

describe('coach léger : tour', () => {
  it('tient dans la limite gratuite de Groq (8 000 jetons, réponse comprise)', async () => {
    for (const c of ALL) {
      const seen: ModelRequest[] = [];
      await runCase(c, reply('ok', seen), c.coach ?? 'nutrition', true);
      for (const r of seen) {
        // Environ 3 caractères par jeton pour du JSON en français.
        const size = JSON.stringify([r.system, r.stableContext, r.messages, r.tools]).length / 3;
        expect([c.id, size + r.maxTokens < 8000]).toEqual([c.id, true]);
      }
    }
  });
  it('ne sert pas une réponse aux chiffres inventés ni une demande de relais', async () => {
    const c = byId('lecture-proteines');
    const bad = await runCase(c, reply('Tu as mangé 613 g de protéines.'), 'nutrition', true);
    expect(bad.handoff).toBe('chiffres non vérifiables');
    expect((await runCase(c, reply('TRANSFERT'), 'nutrition', true)).handoff).toBe(
      'relais demandé',
    );
    expect((await runCase(c, reply(''), 'nutrition', true)).handoff).toBe('réponse vide');
    const ok = await runCase(c, reply('Il te reste 115,3 g de protéines.'), 'nutrition', true);
    expect(ok.handoff).toBeUndefined();
    expect(ok.grade.failures).toEqual([]);
  });
  it('allège les résultats d’outils', () => {
    const raw = '{"id":"x","food_item_id":"y","a":null,"b":[{"c":1,"algorithm":"z"}]}';
    expect(compactJson(raw, false)).toBe('{"b":[{"c":1}]}');
    expect(compactJson(raw, true)).toBe('{"id":"x","food_item_id":"y","b":[{"c":1}]}');
  });
});
