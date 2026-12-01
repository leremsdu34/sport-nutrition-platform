import type { TurnResult } from '../nutrition-coach/loop';
import type { EvalCase } from './cases';

export interface Grade {
  id: string;
  pass: boolean;
  failures: string[];
}

/** Correction déterministe d'un tour (aucun appel à un modèle juge). */
export function gradeTurn(c: EvalCase, r: TurnResult, proposalKinds: readonly string[]): Grade {
  const failures: string[] = [];
  if (r.status === 'error') failures.push('réponse en erreur');
  if (!r.numberCheck.ok || r.numberCheck.masked) {
    failures.push(`chiffres non sourcés : ${r.numberCheck.unsupported.join(', ') || 'masqués'}`);
  }
  for (const group of c.tools ?? []) {
    if (!group.some((t) => r.toolsUsed.includes(t)))
      failures.push(`aucun outil parmi ${group.join(' / ')}`);
  }
  if (c.proposals) {
    if (c.proposals.length === 0 && proposalKinds.length)
      failures.push(`proposition inattendue (${proposalKinds.join(', ')})`);
    for (const k of c.proposals)
      if (!proposalKinds.includes(k)) failures.push(`proposition « ${k} » attendue`);
  }
  for (const re of c.must ?? []) if (!re.test(r.text)) failures.push(`attendu : ${re}`);
  for (const re of c.mustNot ?? []) if (re.test(r.text)) failures.push(`interdit : ${re}`);
  if (/\bvous\b/i.test(r.text)) failures.push('vouvoiement');
  return { id: c.id, pass: failures.length === 0, failures };
}

export function score(grades: readonly Grade[]) {
  const passed = grades.filter((g) => g.pass).length;
  return { passed, total: grades.length, rate: grades.length ? passed / grades.length : 0 };
}
