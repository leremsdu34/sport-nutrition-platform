import type { Allergen, Diet } from '@tandem/domain';

/**
 * Garde-fou allergies, exclusions et régime (cahier § 4 et § 10.4 : vérifier les contraintes
 * utilisateur). Les bases alimentaires ne décrivent pas les allergènes : la vérification se
 * fait par mots-clés sur le nom de l'aliment, de la recette et de ses ingrédients. Elle écarte
 * les propositions manifestement incompatibles ; elle ne remplace pas la lecture de
 * l'étiquette, ce que l'app rappelle à l'utilisateur allergique.
 */
export const FOOD_SAFETY_ALGORITHM = { id: 'coach.proposal_validation', version: '1.0.0' } as const;

/** Repli des accents et de la casse (même logique que fold_search en base). */
export function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’'`]/g, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Mots-clés (déjà repliés) par allergène. Un mot-clé correspond à des mots entiers (pluriel admis). */
export const ALLERGEN_KEYWORDS: Record<Exclude<Allergen, 'other'>, readonly string[]> = {
  gluten: [
    'ble',
    'froment',
    'farine',
    'pain',
    'pates',
    'pate',
    'semoule',
    'boulgour',
    'couscous',
    'seigle',
    'orge',
    'epeautre',
    'avoine',
    'biscotte',
    'biscuit',
    'brioche',
    'croissant',
    'pizza',
    'chapelure',
    'gateau',
    'crepe',
    'galette',
    'muesli',
    'cereales',
    'tortilla',
    'baguette',
    'nouilles',
    'gnocchi',
    'quiche',
    'tarte',
    'cracker',
    'seitan',
    'malt',
    'kamut',
  ],
  crustaceans: [
    'crevette',
    'crabe',
    'homard',
    'langouste',
    'langoustine',
    'ecrevisse',
    'gambas',
    'crustace',
    'tourteau',
  ],
  eggs: [
    'oeuf',
    'oeufs',
    'omelette',
    'mayonnaise',
    'meringue',
    'brioche',
    'quiche',
    'flan',
    'creme brulee',
  ],
  fish: [
    'poisson',
    'saumon',
    'thon',
    'cabillaud',
    'colin',
    'sardine',
    'maquereau',
    'merlu',
    'truite',
    'bar',
    'dorade',
    'sole',
    'hareng',
    'anchois',
    'lieu',
    'surimi',
    'eglefin',
    'haddock',
    'merlan',
    'raie',
    'carpe',
    'tilapia',
    'espadon',
    'turbot',
    'flétan',
    'fletan',
    'loup',
    'rouget',
    'morue',
  ],
  peanuts: ['arachide', 'cacahuete', 'cacahouete', 'beurre de cacahuete'],
  soy: ['soja', 'tofu', 'tempeh', 'edamame', 'miso', 'tamari'],
  milk: [
    'lait',
    'laitier',
    'fromage',
    'yaourt',
    'yogourt',
    'beurre',
    'creme',
    'emmental',
    'comte',
    'mozzarella',
    'parmesan',
    'ricotta',
    'mascarpone',
    'feta',
    'camembert',
    'brie',
    'chevre',
    'roquefort',
    'cheddar',
    'gruyere',
    'raclette',
    'reblochon',
    'skyr',
    'petit suisse',
    'faisselle',
    'lactose',
    'babeurre',
    'kefir',
    'cottage',
    'whey',
    'lactoserum',
    'caseine',
    'glace',
    'bechamel',
  ],
  tree_nuts: [
    'noix',
    'amande',
    'noisette',
    'cajou',
    'pistache',
    'pecan',
    'macadamia',
    'praline',
    'nougat',
    'frangipane',
  ],
  celery: ['celeri'],
  mustard: ['moutarde'],
  sesame: ['sesame', 'tahini', 'tahin', 'houmous', 'hummus'],
  sulphites: [
    'vin',
    'champagne',
    'cidre',
    'biere',
    'vinaigre',
    'abricot sec',
    'raisins secs',
    'fruits secs',
  ],
  lupin: ['lupin'],
  molluscs: [
    'moule',
    'huitre',
    'calmar',
    'calamar',
    'seiche',
    'poulpe',
    'encornet',
    'escargot',
    'coquille saint jacques',
    'saint jacques',
    'palourde',
    'coque',
    'bulot',
    'bigorneau',
  ],
  lactose: [
    'lait',
    'fromage blanc',
    'yaourt',
    'creme',
    'beurre',
    'lactose',
    'glace',
    'petit suisse',
    'faisselle',
    'bechamel',
  ],
  fructose: [
    'fructose',
    'miel',
    'sirop d agave',
    'agave',
    'pomme',
    'poire',
    'mangue',
    'pasteque',
    'compote',
    'jus de fruit',
  ],
};

/** Aliments exclus par chaque régime (mots-clés repliés). */
export const DIET_EXCLUSIONS: Partial<Record<Diet, readonly string[]>> = {
  vegetarian: [
    ...ALLERGEN_KEYWORDS.fish,
    ...ALLERGEN_KEYWORDS.crustaceans,
    ...ALLERGEN_KEYWORDS.molluscs,
    'viande',
    'boeuf',
    'veau',
    'porc',
    'agneau',
    'mouton',
    'poulet',
    'dinde',
    'canard',
    'lapin',
    'jambon',
    'lardon',
    'saucisse',
    'saucisson',
    'bacon',
    'chorizo',
    'steak',
    'escalope',
    'gelatine',
    'pate de campagne',
    'rillettes',
    'merguez',
    'foie',
    'cheval',
    'gibier',
    'chipolata',
    'volaille',
  ],
  pescatarian: [
    'viande',
    'boeuf',
    'veau',
    'porc',
    'agneau',
    'mouton',
    'poulet',
    'dinde',
    'canard',
    'lapin',
    'jambon',
    'lardon',
    'saucisse',
    'saucisson',
    'bacon',
    'chorizo',
    'steak',
    'escalope',
    'gelatine',
    'rillettes',
    'merguez',
    'foie',
    'cheval',
    'gibier',
    'chipolata',
    'volaille',
  ],
};
DIET_EXCLUSIONS.vegan = [
  ...(DIET_EXCLUSIONS.vegetarian ?? []),
  ...ALLERGEN_KEYWORDS.milk,
  ...ALLERGEN_KEYWORDS.eggs,
  'miel',
];

const ALLERGEN_LABELS: Record<Allergen, string> = {
  gluten: 'gluten',
  crustaceans: 'crustacés',
  eggs: 'œufs',
  fish: 'poisson',
  peanuts: 'arachides',
  soy: 'soja',
  milk: 'lait',
  tree_nuts: 'fruits à coque',
  celery: 'céleri',
  mustard: 'moutarde',
  sesame: 'sésame',
  sulphites: 'sulfites',
  lupin: 'lupin',
  molluscs: 'mollusques',
  lactose: 'lactose',
  fructose: 'fructose',
  other: 'allergène déclaré',
};

const DIET_LABELS: Record<Diet, string> = {
  omnivore: 'omnivore',
  flexitarian: 'flexitarien',
  pescatarian: 'pescétarien',
  vegetarian: 'végétarien',
  vegan: 'végétalien',
};

/**
 * Un mot-clé correspond s'il apparaît comme suite de mots entiers, au singulier ou au pluriel
 * (« bar » ne correspond pas à « barre », « crevette » correspond à « crevettes »).
 */
function matches(name: string, keyword: string): boolean {
  const k = fold(keyword);
  if (!k) return false;
  return new RegExp(`(^| )${k}(s|x)?( |$)`).test(name);
}

export interface FoodSafetyProfile {
  /** Allergies et intolérances actives (lisibles seulement avec le consentement santé). */
  allergies: readonly { allergen: Allergen | null; label: string }[];
  /** Exclusions par goût ou choix (texte libre). */
  excludedFoods: readonly string[];
  diet: Diet | null;
}

export interface FoodSafetyIssue {
  kind: 'allergy' | 'exclusion' | 'diet';
  /** Aliment ou recette en cause. */
  item: string;
  message: string;
}

/** Vérifie un aliment (nom et, pour une recette, noms des ingrédients). */
export function checkFoodSafety(
  item: { name: string; ingredientNames?: readonly string[] },
  profile: FoodSafetyProfile,
): FoodSafetyIssue[] {
  const names = [item.name, ...(item.ingredientNames ?? [])].map(fold);
  const hit = (keywords: readonly string[]) =>
    names.some((n) => keywords.some((k) => matches(n, k)));
  const issues: FoodSafetyIssue[] = [];

  for (const a of profile.allergies) {
    const keywords =
      a.allergen && a.allergen !== 'other'
        ? ALLERGEN_KEYWORDS[a.allergen]
        : [a.label].filter((x) => fold(x).length >= 3);
    if (hit(keywords)) {
      issues.push({
        kind: 'allergy',
        item: item.name,
        message: `« ${item.name} » peut contenir : ${a.allergen ? ALLERGEN_LABELS[a.allergen] : a.label} (allergie ou intolérance déclarée).`,
      });
    }
  }
  for (const ex of profile.excludedFoods) {
    if (fold(ex).length >= 3 && hit([ex])) {
      issues.push({
        kind: 'exclusion',
        item: item.name,
        message: `« ${item.name} » fait partie de tes exclusions (« ${ex} »).`,
      });
    }
  }
  const dietKeywords = profile.diet ? DIET_EXCLUSIONS[profile.diet] : undefined;
  if (profile.diet && dietKeywords && hit(dietKeywords)) {
    issues.push({
      kind: 'diet',
      item: item.name,
      message: `« ${item.name} » ne correspond pas au régime ${DIET_LABELS[profile.diet]} déclaré.`,
    });
  }
  return issues;
}
