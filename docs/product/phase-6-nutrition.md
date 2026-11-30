# Phase 6 — Nutrition

Référence : cahier des charges V2 § 7 (nutrition), § 8 (moteur nutritionnel), § 10.3 (lien avec
le calendrier sportif) et § 20 (Phase 6, dans l'ordre recommandé : journal manuel, référentiel,
calculs, recettes, code-barres, journées types et carb cycling, calendrier nutritionnel,
prévu / réel, bilans) ; dossier Phase 0 § 9 ; spec design Phase 1 (écran Nutrition).

Règle de l'architecture : **le moteur calcule, Claude interprète, l'utilisateur décide**. Tous les
chiffres viennent de `@tandem/nutrition-engine` (fonctions pures, testées, sans Supabase, React
ni IA). Pas de reconnaissance photo ni de coach alimentaire ici (Phases 7 et 9).

Garde-fous (cahier § 8.4) : aucune réduction automatique des apports, aucune compensation d'un
écart les jours suivants, jamais de niveau de glucides LOW proposé d'office, pas de rouge ni de
message culpabilisant pour un objectif dépassé. Une valeur inconnue reste inconnue (`null`),
jamais 0 ; un total qui contient des valeurs inconnues est affiché comme un minimum.

## Écrans

| Écran                                       | Contenu                                                                                                                                      |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Nutrition (`/nutrition`)                    | « Que me reste-t-il à manger ? » : type de journée du jour, kcal restantes, barres de macros, journal par repas avec provenance, repas prévus (pointillés, « Noter »), prévu / réel, hydratation |
| Journal d'une date (`/nutrition/jour`)      | le même écran pour une date choisie depuis la semaine                                                                                         |
| Ajouter (`/nutrition/ajouter`)              | recherche (insensible aux accents), récents, favoris, mes aliments, recettes ; scan ; création d'aliment                                     |
| Quantité (`/nutrition/quantite`)            | quantité en g, ml, portion nommée ou part de recette ; valeurs calculées ; provenance et licence ; favori ; portions personnelles ; modification ou retrait d'une saisie |
| Code-barres (`/nutrition/scanner`)          | caméra (iOS, Android) ou saisie du code (partout, seule possibilité sur le web)                                                               |
| Aliment (`/nutrition/aliment`)              | création ou modification d'un aliment personnel ; vérification d'un produit Open Food Facts ; contrôle énergie / macros                     |
| Mes aliments (`/nutrition/aliments`)        | aliments personnels et produits scannés                                                                                                      |
| Recettes (`/nutrition/recettes`)            | liste, favori, duplication ; éditeur avec recalcul immédiat (par part, pour 100 g, poids cru / cuit, rendement)                              |
| Types de journée (`/nutrition/journees`)    | types avec objectifs, type par défaut, calculateur de besoins, carb cycling LOW / MODERATE / HIGH, historique des objectifs                  |
| Modèles (`/nutrition/modeles`)              | journées types et repas types, application à une ou plusieurs dates, duplication                                                             |
| Ma semaine (`/nutrition/semaine`)           | séances prévues et réalisées, type de chaque jour, suggestion du moteur avec ses raisons (« Valider »), repas prévus et notés                  |
| Bilan (`/nutrition/bilan`)                  | 7, 14 ou 30 jours : moyennes sur les jours saisis, écart aux objectifs, répartition des repas, glucides par niveau, entraînement / repos     |
| Accueil                                     | carte « Apports du jour » (kcal restantes et macros)                                                                                         |
| Saisie rapide (+)                           | Rechercher, Code-barres, Recette                                                                                                             |

## Référentiel alimentaire

- **CIQUAL 2025** (Anses, Licence Ouverte Etalab 2.0, doi:10.57745/RDMHWY) : 3 484 aliments
  chargés par la migration `20261201090100_ciqual_2025.sql`, générée par
  `node scripts/import-ciqual.mts <dossier-xml> 2025-11-03` (l'en-tête porte la SHA-256 des
  fichiers sources). Référentiel en lecture seule pour les utilisateurs.
- Conversion : « - » → inconnu ; « traces » et « < x » → 0 ; protéines = N × 6,25 ; énergie
  = kcal du règlement UE 1169/2011 ; micronutriments retenus : sodium, potassium, calcium,
  magnésium, phosphore, fer, zinc, vitamines C, D, B12, folates, eau. Confiance = moyenne des
  codes A (1), B (0,75), C (0,5), D (0,25) sur énergie, protéines, glucides, lipides.
- **Open Food Facts** (ODbL) : interrogé depuis l'appareil pour un code-barres
  (`@tandem/integrations`, User-Agent sur mobile, paramètre `app_name` sur le web). Le produit
  est d'abord cherché parmi les aliments de l'utilisateur ; s'il vient d'Open Food Facts, ses
  valeurs sont **vérifiées par l'utilisateur** avant d'être enregistrées comme aliment personnel
  (`source_code = 'off'`, code-barres, date d'import). Produit absent : création manuelle avec le
  code-barres, retrouvée au prochain scan.
- **Aliments personnels** : toujours `declared`, rattachés à leur propriétaire (RLS).

### RGPD

Seul le code-barres part vers Open Food Facts (avec l'adresse IP de l'appareil, comme pour toute
requête web) ; l'écran de scan le dit. Aucune image n'est enregistrée (permission caméra limitée
à la lecture du code ; pas de micro). Évolution possible : passer par une Edge Function pour
masquer l'IP de l'utilisateur.

## Moteur (algorithmes versionnés, table `algorithm_versions`)

| Algorithme                         | Rôle                                                                                                           |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `nutrition.portion` 1.0.0          | quantité saisie → quantité de référence (g/ml, portion, part, masse volumique) ; valeurs figées de la saisie   |
| `nutrition.recipe` 1.0.0           | total, par part, pour 100 g, poids cru / cuit, rendement                                                       |
| `nutrition.day_totals` 1.0.0       | totaux par repas et par jour ; ce qu'il reste par rapport aux objectifs                                        |
| `nutrition.energy_check` 1.0.0     | cohérence énergie / macros (4-4-9, fibres 2, alcool 7 ; tolérance 10 % ou 15 kcal)                             |
| `nutrition.needs` 1.0.0            | métabolisme de base (Mifflin-St Jeor par défaut, Harris-Benedict, Katch-McArdle), activité hors sport, séances (MET nets) |
| `nutrition.targets` 1.0.0          | objectifs proposés selon la direction (perte, maintien, prise), avec plafond de déficit 20 % et plancher au métabolisme de base |
| `nutrition.carb_cycling` 1.0.0     | LOW 3, MODERATE 5, HIGH 7 g/kg ; protéines et lipides constants ; plancher énergétique                         |
| `nutrition.day_type_suggestion` 1.0.0 | type de journée suggéré d'après les séances du jour (≥ 90 min ou RPE ≥ 7 → HIGH) ; sans séance : type par défaut |
| `nutrition.plan_vs_actual` 1.0.0   | prévu / réel par repas (comme prévu à 10 % ou 50 kcal près)                                                    |
| `nutrition.review` 1.0.0           | bilan de période                                                                                               |

Les objectifs ne sont jamais appliqués sans validation : une proposition validée garde
`origin = 'engine'`, sa version d'algorithme et son explication ; chaque changement est
historisé dans `nutrition_target_history` (lecture seule).

## Base de données (migration `20261201090000_nutrition.sql`)

`food_sources`, `food_items` (référentiel et aliments personnels), `food_portions`,
`food_favorites`, `recipes`, `recipe_ingredients`, `nutrition_day_types`,
`nutrition_target_history`, `nutrition_templates`, `nutrition_template_items`,
`nutrition_plan_days`, `nutrition_plan_items`, `food_entries`, `hydration_logs` ; RPC
`search_foods`, `duplicate_recipe`, `duplicate_template`, `apply_nutrition_template`.
RLS sur toutes les tables, droits par colonne ; `source_type` et `validation_status` d'une saisie
sont réservés au serveur (reconnaissance photo, Phase 9). Tests pgTAP :
`supabase/tests/database/06_nutrition.test.sql`.

### Écarts au dossier Phase 0

- Pas de table `food_logs` séparée : une saisie (`food_entries`) porte sa date, son repas et ses
  valeurs figées ; les totaux du jour sont calculés, jamais stockés.
- Code-barres en colonne de `food_items` (unique par utilisateur) plutôt qu'une table
  `food_barcodes`.
- `nutrition_templates` (journée ou repas) remplace `day_templates` et `meal_templates`.
- Bilans calculés à la demande (pas de table de résumés) ; ils seront mis en cache si besoin.

## Limites connues

- Pas encore de saisie vocale, photo ni de reconnaissance (Phases 7 et 9).
- Le niveau de carb cycling d'un jour se choisit par le type de journée ; la suggestion ne
  l'applique qu'après « Valider ».
- La recherche porte sur le nom et la marque ; pas encore de synonymes.
