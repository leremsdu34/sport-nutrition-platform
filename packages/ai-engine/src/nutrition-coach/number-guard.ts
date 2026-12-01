/**
 * Contrôle des chiffres de la réponse (coach.number_check 1.0.0, critère de sortie Phase 7 :
 * aucun chiffre qui ne vient pas d'un outil). Chaque nombre de la réponse finale doit se
 * retrouver, à l'arrondi d'affichage près, dans un résultat d'outil, le message de
 * l'utilisateur ou le contexte du tour. Exceptions : petits entiers (≤ 10, « 2 repas »),
 * jours d'une date écrite en toutes lettres, heures (« 12 h 30 »).
 */
export const NUMBER_CHECK = { id: 'coach.number_check', version: '1.0.0' } as const;

const MONTHS =
  'janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre';
const SEP = '[\\u0020\\u00a0\\u202f]';

/** Nombres d'un texte français : « 2 400 », « 1,5 », « 12.5 », « -10 ». */
export function extractNumbers(text: string): number[] {
  const cleaned = text
    // dates ISO, heures, jours d'une date en toutes lettres, J+14 : exemptés
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/\b\d{1,2}\s?h\s?\d{0,2}\b/gi, ' ')
    .replace(new RegExp(`\\b\\d{1,2}(er)?${SEP}+(${MONTHS})(${SEP}+\\d{4})?`, 'gi'), ' ')
    .replace(/\bJ[+-]\d+\b/g, ' ');
  const re = new RegExp(`\\d{1,3}(?:${SEP}\\d{3})+(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?`, 'g');
  const out: number[] = [];
  for (const m of cleaned.matchAll(re)) {
    const n = Number(m[0].replace(new RegExp(SEP, 'g'), '').replace(',', '.'));
    if (Number.isFinite(n)) out.push(n);
  }
  return out;
}

/** Nombres d'une valeur JSON (récursif), y compris ceux écrits dans des chaînes. */
export function collectNumbers(value: unknown, into: number[] = []): number[] {
  if (typeof value === 'number') into.push(value);
  else if (typeof value === 'string') into.push(...extractNumbers(value));
  else if (Array.isArray(value)) for (const v of value) collectNumbers(v, into);
  else if (value && typeof value === 'object')
    for (const v of Object.values(value)) collectNumbers(v, into);
  return into;
}

export interface NumberCheckResult {
  ok: boolean;
  checked: number;
  /** Nombres de la réponse introuvables dans les sources. */
  unsupported: number[];
  version: string;
}

function supported(x: number, sources: readonly number[]): boolean {
  for (const a of sources) {
    if (Math.abs(x - a) <= Math.max(0.5, Math.abs(a) * 0.005) + 1e-9) return true;
    // ratio 0,95 cité « 95 % »
    if (Math.abs(a) <= 2 && Math.abs(x - a * 100) <= 0.5 + 1e-9) return true;
  }
  return false;
}

export function checkNumbers(answer: string, sources: readonly number[]): NumberCheckResult {
  const found = extractNumbers(answer).filter((n) => !(Number.isInteger(n) && n >= 0 && n <= 10));
  const unsupported = [...new Set(found.filter((n) => !supported(n, sources)))];
  return {
    ok: unsupported.length === 0,
    checked: found.length,
    unsupported,
    version: `${NUMBER_CHECK.id}@${NUMBER_CHECK.version}`,
  };
}
