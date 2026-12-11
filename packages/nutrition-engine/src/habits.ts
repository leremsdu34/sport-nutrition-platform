/**
 * Aliments habituels pendant la recherche (demande de Remi du 11/12/2026) : quand on tape un
 * nom, les aliments déjà notés qui correspondent passent en premier, les plus souvent notés
 * d'abord, puis les plus récents.
 */

/** Minuscules, sans accents ni ponctuation, pour comparer des noms d'aliments. */
export function normalizeFoodText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Vrai quand chaque mot tapé est le début d'un mot du nom (ou de la marque) :
 * « pou bla » trouve « Blanc de poulet », « yaou » trouve « Yaourt nature ».
 */
export function matchesFoodQuery(query: string, name: string, brand?: string | null): boolean {
  const words = normalizeFoodText(query).split(' ').filter(Boolean);
  if (!words.length) return false;
  const text = normalizeFoodText(`${name} ${brand ?? ''}`).split(' ');
  return words.every((w) => text.some((t) => t.startsWith(w)));
}

export interface HabitualFood {
  name: string;
  brand?: string | null;
  /** Nombre de fois où l'aliment a été noté récemment. */
  count: number;
}

/**
 * Aliments habituels qui correspondent au texte tapé : les plus souvent notés d'abord, à
 * égalité l'ordre reçu (du plus récent au plus ancien).
 */
export function rankHabitualFoods<T extends HabitualFood>(
  query: string,
  foods: readonly T[],
  limit = 5,
): T[] {
  return foods
    .map((f, i) => ({ f, i }))
    .filter(({ f }) => matchesFoodQuery(query, f.name, f.brand))
    .sort((a, b) => b.f.count - a.f.count || a.i - b.i)
    .slice(0, limit)
    .map(({ f }) => f);
}
