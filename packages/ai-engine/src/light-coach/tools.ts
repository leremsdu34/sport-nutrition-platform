import { MEAL_SLOTS } from '@tandem/domain';
import type { CoachToolbox } from '../nutrition-coach/loop';
import { date, obj, rationale, title, tool } from '../nutrition-coach/tools';

/**
 * Outils du coach léger : ceux du coach complet, avec des entrées simplifiées. Les petits modèles
 * recopient mal les UUID et les champs « null » : les identifiants deviennent a1, a2 (aliments)
 * et r1 (recettes), retraduits par l'application avant l'appel au vrai outil.
 */
const items = {
  type: 'array',
  description: 'De 1 à 12 lignes.',
  items: obj({
    id: { type: 'string', description: 'Identifiant court lu dans les données (a1, r2).' },
    grams: { type: 'number', description: 'Quantité en grammes.' },
  }),
};
export const LIGHT_MEAL_TOOLS = [
  tool(
    'search_foods',
    'Cherche un aliment absent des données jointes (« saumon », « skyr »). Renvoie son identifiant et ses valeurs pour 100 g.',
    obj({ query: { type: 'string', description: 'Nom simple en français.' } }),
  ),
  tool(
    'calculate_nutrition_summary',
    'Calcule les valeurs et le total d’une liste d’aliments.',
    obj({ items }),
  ),
  tool(
    'create_meal_proposal',
    'Crée la carte du repas proposé, que l’utilisateur valide. Renvoie les valeurs calculées.',
    obj({
      title,
      rationale: { ...rationale, description: 'Pourquoi ce repas, en une ou deux phrases.' },
      date: date('Date du repas (AAAA-MM-JJ).'),
      meal_slot: { type: 'string', enum: MEAL_SLOTS.filter((s) => s !== 'custom') },
      items,
    }),
  ),
] as const;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const weekday = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', timeZone: 'UTC' });
/** Clés sans intérêt pour le modèle : versions, doublons, effort noté (règle de Remi du 15/12). */
const NOISE = new Set([
  'algorithm',
  'algorithms',
  'incomplete',
  'ratio_pct',
  'from_plan',
  'rpe',
  'basis',
  'day_types_available',
]);
const EFFORT = /,? ?effort jusqu[’']à \d+\/10/g;

/**
 * Boîte à outils vue par le modèle léger : résultats sans valeurs nulles ni clés techniques,
 * identifiants courts, entrées retraduites. `withIds` : false pour une réponse en lecture (les
 * identifiants ne servent alors à rien).
 */
export function lightToolbox(inner: CoachToolbox, withIds: boolean): CoachToolbox {
  const alias = new Map<string, string>();
  const source = new Map<string, string>();
  const short = (uuid: string, recipe: boolean) => {
    const known = alias.get(uuid);
    if (known) return known;
    const id = `${recipe ? 'r' : 'a'}${alias.size + 1}`;
    alias.set(uuid, id);
    source.set(id, uuid);
    return id;
  };
  const walk = (v: unknown, parent: string): unknown => {
    if (Array.isArray(v)) return v.map((x) => walk(x, parent));
    if (typeof v === 'string')
      // Jour de la semaine joint à la date : ces modèles se trompent en le calculant.
      return DAY.test(v) ? `${v} (${weekday(v)})` : v.replace(EFFORT, '');
    if (!v || typeof v !== 'object') return v;
    const out: [string, unknown][] = [];
    for (const [k, x] of Object.entries(v)) {
      if (x === null || NOISE.has(k)) continue;
      if (typeof x === 'string' && UUID.test(x)) {
        const recipe = k === 'recipe_id' || (k === 'id' && parent === 'recipes');
        // Les autres identifiants (types de journée, séances, mémoire) ne lui servent à rien.
        const food = k === 'food_item_id' || (k === 'id' && parent === 'results');
        if (withIds && (recipe || food)) out.push(['id', short(x, recipe)]);
        continue;
      }
      out.push([k, walk(x, k)]);
    }
    return Object.fromEntries(out);
  };
  const clean = (content: string) => {
    try {
      return JSON.stringify(walk(JSON.parse(content), ''));
    } catch {
      return content;
    }
  };
  const lines = (input: unknown) =>
    (Array.isArray(input) ? input : []).map((l: { id?: unknown; grams?: unknown }) => {
      const id = String(l?.id ?? '').trim();
      const uuid = source.get(id) ?? null;
      return {
        food_item_id: id.startsWith('r') ? null : (uuid ?? id),
        recipe_id: id.startsWith('r') ? (uuid ?? id) : null,
        grams: Number(l?.grams),
      };
    });
  return {
    label: (n) => inner.label(n),
    async run(name, input) {
      const i = (input ?? {}) as Record<string, unknown>;
      const unknown = (Array.isArray(i.items) ? i.items : []).filter(
        (l: { id?: unknown }) => !source.has(String(l?.id ?? '').trim()),
      );
      if (unknown.length)
        return {
          isError: true,
          content: `Identifiant inconnu : ${unknown.map((l: { id?: unknown }) => l?.id).join(', ')}. Recopie un identifiant des données (a1, r2…) ou cherche l’aliment avec search_foods.`,
        };
      const full =
        name === 'search_foods'
          ? { query: i.query, limit: 5 }
          : name === 'calculate_nutrition_summary'
            ? { items: lines(i.items) }
            : name === 'create_meal_proposal'
              ? {
                  ...i,
                  date: String(i.date ?? '').slice(0, 10),
                  meal_label: null,
                  items: lines(i.items),
                }
              : input;
      const out = await inner.run(name, full);
      return { ...out, content: clean(out.content) };
    },
  };
}
