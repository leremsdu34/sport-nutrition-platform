/** Paramètres partagés par la recherche, le scan, la création d'aliment et l'écran de quantité. */
export type AddParams = {
  date?: string;
  slot?: string;
  label?: string;
  /** journal (par défaut), pick (ingrédient ou ligne d'un modèle), plan (repas prévu). */
  mode?: 'journal' | 'pick' | 'plan';
  noRecipes?: string;
};

/** Paramètres renseignés uniquement (les routes typées refusent les valeurs indéfinies). */
export function addParams(p: AddParams): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of ['date', 'slot', 'label', 'mode', 'noRecipes'] as const) {
    const v = p[k];
    if (typeof v === 'string' && v !== '') out[k] = v;
  }
  return out;
}
