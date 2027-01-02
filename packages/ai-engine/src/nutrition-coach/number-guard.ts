/**
 * Contrôle des chiffres de la réponse (coach.number_check, critère de sortie Phase 7 :
 * aucun chiffre qui ne vient pas d'un outil). Chaque nombre de la réponse finale doit se
 * retrouver, à l'arrondi d'affichage près, dans un résultat d'outil, le message de
 * l'utilisateur ou le contexte du tour. Exceptions : petits entiers (≤ 10, « 2 repas »),
 * jours d'une date écrite en toutes lettres, heures (« 12 h 30 »).
 *
 * 1.1.0 : profil « sport ». Le coach sportif recommande des durées, distances, allures,
 * séries, répétitions et charges de séance (« 6 × 800 m à 4:35/km », « 3 séries de 12 ») :
 * ce sont des recommandations, pas des données, et elles ne sont plus exigées dans les
 * outils. Les chiffres calculés (charge, rapport aigu/chronique, moyennes, pourcentages
 * d'évolution, kcal) restent contrôlés.
 */
export const NUMBER_CHECK = { id: 'coach.number_check', version: '1.1.0' } as const;

/**
 * nutrition : tout est contrôlé ; sport : les recommandations de séance sont exemptées ; light
 * (coach léger) : en plus, les quantités d'aliments conseillées (« 150 g de riz »), qui sont des
 * recommandations. Les valeurs nutritionnelles (« 30 g de protéines », kcal) restent contrôlées.
 */
export type NumberGuardProfile = 'nutrition' | 'sport' | 'light';

const MONTHS =
  'janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre';
const SEP = '[\\u0020\\u00a0\\u202f]';
const NUM = `\\d{1,3}(?:${SEP}\\d{3})+(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?`;
/** Unités d'une prescription de séance (durée, distance, répétitions, charge, vitesse, FC). */
const SESSION_UNITS =
  'km\\/h|km|kilomètres?|m|mètres?|metres?|min|minutes?|mn|sec|secondes?|s|kg|séries?|series?|répétitions?|repetitions?|reps?|rép|tours?|fois|bpm';
/** Ce que le coach sportif recommande : retiré avant le contrôle (profil sport). */
const SESSION_PATTERNS: readonly RegExp[] = [
  // allures : 4:35/km, 4'35, 5:10 min/km
  /\b\d{1,2}[:'’]\d{2}(?:\s?(?:min)?\s?\/\s?km)?/g,
  // 6 × 800 m, 3x12, 10 × 1 min
  new RegExp(
    `(?:${NUM})${SEP}?[x×]${SEP}?(?:${NUM})(?:${SEP}?(?:${SESSION_UNITS}))?(?![\\p{L}\\d])`,
    'giu',
  ),
  // 45 min, 8 à 10 répétitions, 20-30 min, 10 000 m, 2 min 30
  new RegExp(
    `(?:(?:${NUM})${SEP}*(?:à|-|–|et|ou)${SEP}*)?(?:${NUM})${SEP}?(?:${SESSION_UNITS})(?![\\p{L}\\d])(?:${SEP}?\\d{1,2}(?![\\p{L}\\d]))?`,
    'giu',
  ),
  // 80 % de VMA, 75 % de ta FC max, 70 % du 1RM
  new RegExp(
    `(?:${NUM})${SEP}?%${SEP}*(?:de|du)${SEP}+(?:(?:ta|la|ton|sa)${SEP}+)?(?:VMA|FC${SEP}?max|FCM|1${SEP}?RM|RM|max)`,
    'giu',
  ),
];

/** Quantité d'aliment (« 150 g de riz », « 1 à 2 »), sauf nutriment. */
const PORTION = new RegExp(
  `(?:(?:${NUM})${SEP}*(?:à|-|–|ou)${SEP}*)?(?:${NUM})${SEP}?(?:g|ml)(?:\\*\\*)?${SEP}+(?:de${SEP}+|d['’])(?!(?:\\*\\*)?(?:prot|gluc|lipid|fibre|sucre|sel|mati|graisse|macro))`,
  'giu',
);

/** Retire les recommandations de séance d'un texte (profil sport). */
export function stripSessionPrescriptions(text: string): string {
  return SESSION_PATTERNS.reduce((t, re) => t.replace(re, ' '), text);
}

/** Nombres d'un texte français : « 2 400 », « 1,5 », « 12.5 », « -10 ». */
export function extractNumbers(text: string, profile: NumberGuardProfile = 'nutrition'): number[] {
  const advice = profile === 'light' ? text.replace(PORTION, ' ') : text;
  const cleaned = (profile === 'nutrition' ? advice : stripSessionPrescriptions(advice))
    // dates ISO, heures, jours d'une date en toutes lettres, J+14 : exemptés
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/\b\d{1,2}\s?h\s?\d{0,2}\b/gi, ' ')
    .replace(new RegExp(`\\b\\d{1,2}(er)?${SEP}+(${MONTHS})(${SEP}+\\d{4})?`, 'gi'), ' ')
    .replace(/\bJ[+-]\d+\b/g, ' ');
  const re = new RegExp(NUM, 'g');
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

export function checkNumbers(
  answer: string,
  sources: readonly number[],
  profile: NumberGuardProfile = 'nutrition',
): NumberCheckResult {
  const found = extractNumbers(answer, profile).filter(
    (n) => !(Number.isInteger(n) && n >= 0 && n <= 10),
  );
  const unsupported = [...new Set(found.filter((n) => !supported(n, sources)))];
  return {
    ok: unsupported.length === 0,
    checked: found.length,
    unsupported,
    version: `${NUMBER_CHECK.id}@${NUMBER_CHECK.version}`,
  };
}
