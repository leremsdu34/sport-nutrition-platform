# Phase 7 — Coach alimentaire IA

Référence : cahier des charges V2 § 9 (coach alimentaire), § 10 (coordination, mémoire), § 16
(IA : prompts versionnés, sorties contrôlées) et § 20 (Phase 7) ; dossier Phase 0 § 12 (politique
de validation) et § 13 (Claude : Messages API et boucle maison).

Règle de l'architecture : **le moteur calcule, le modèle d'IA interprète et propose, le moteur
central contrôle, l'utilisateur décide**.

Fournisseur du modèle interchangeable (`COACH_PROVIDER`) : **Gemini** (offre gratuite Google AI
Studio, choix de Remi pour démarrer) ou **Claude** (Anthropic, offre payante). Prompt, outils,
contrôles et évaluation sont les mêmes ; seul l'adaptateur change
(`packages/ai-engine/src/nutrition-coach/gemini.ts` ou `anthropic.ts`). Le coach ne recalcule rien : chaque chiffre qu'il cite sort d'un
outil, donc de `@tandem/nutrition-engine`.

## Parcours

| Écran                                | Contenu                                                                                                                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Coach IA (`/coach`)                  | activation (consentement `ai_coach`), questions de départ, « Bilan du jour », « Bilan de la semaine », conversation en direct (outil consulté affiché), reprise d'une conversation   |
| Carte de proposition                 | repas, journée type, changement d'objectif ou élément de mémoire ; valeurs recalculées par le moteur ; « Pourquoi ? » (raison, contrôles appliqués, algorithmes) ; Valider / Refuser |
| Mémoire du coach (`/profil/memoire`) | ce que le coach retient, par catégorie ; ajout, modification, suppression                                                                                                            |

Décisions (Phase 0 § 12.1) : repas, journée type et mémoire demandent une validation simple ; un
objectif demande une confirmation explicite (case « Je confirme »). Un repas accepté s'ajoute au
**plan** de la date, jamais au journal : l'utilisateur le note quand il le mange.

## Fonctionnement

1. L'app envoie le message à l'Edge Function `coach-nutrition` (JWT de l'utilisateur).
2. Contrôles : session, consentement `ai_coach`, clé présente et coach non coupé, quotas
   (40 messages par jour, 3 millions de jetons par mois, réglables).
3. Boucle (`@tandem/ai-engine`) : le modèle (Gemini `gemini-flash-latest` par défaut,
   `COACH_MODEL` pour en fixer un ; s'il est surchargé (503), délai dépassé (40 s), quota
   atteint ou retiré, repli sur `gemini-flash-lite-latest`, ou la liste `GEMINI_FALLBACK_MODELS`,
   gardé pour la suite du tour ; ou Claude `claude-opus-5-5`, réflexion adaptative, repli
   serveur activé) appelle les outils ; le serveur les exécute avec le jeton de l'utilisateur (RLS) et
   renvoie des résultats calculés par les moteurs.
4. Une proposition passe par `@tandem/coach-coordination` : aliments et recettes existants,
   allergies / exclusions / régime, fenêtre de dates, plancher de 1 200 kcal, baisse d'énergie
   limitée à 10 % et jamais un jour de repos, cohérence 4P + 4G + 9L. Refusée, elle revient au
   modèle avec la raison.
5. Contrôle des chiffres de la réponse (`coach.number_check`) : un nombre absent des résultats
   d'outils et du message déclenche une reformulation ; au second échec, la phrase est retirée.
6. Enregistrement : messages, propositions, usage (`ai_usage`), journal d'accès
   (`coach.data_read`). Réponse diffusée en Server-Sent Events.

## Outils

| Outil                                                                                                    | Rôle                                                                 |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `get_user_profile`                                                                                       | objectifs, sports, préférences, allergies (avec consentement santé)  |
| `get_coach_memory`                                                                                       | mémoire validée par l'utilisateur                                    |
| `get_nutrition_library`                                                                                  | types de journée et objectifs, recettes (valeurs du moteur), modèles |
| `get_training_schedule`                                                                                  | séances réalisées et prévues                                         |
| `get_nutrition_targets`                                                                                  | objectifs d'une date, consommé, reste, type de journée suggéré       |
| `get_food_diary`                                                                                         | journal et totaux par repas et par jour                              |
| `get_weekly_nutrition_summary`                                                                           | bilan du moteur (`nutrition.review`)                                 |
| `search_foods`                                                                                           | base alimentaire, valeurs pour 100 g                                 |
| `calculate_nutrition_summary`                                                                            | calcul de lignes par le moteur                                       |
| `create_meal_proposal`, `create_day_template_proposal`, `propose_target_change`, `propose_memory_update` | cartes à valider                                                     |

## Versions

| Élément                     | Version |
| --------------------------- | ------- |
| `coach.nutrition_prompt`    | 1.0.0   |
| `coach.proposal_validation` | 1.0.0   |
| `coach.number_check`        | 1.0.0   |

## Évaluation

60 cas (`packages/ai-engine/src/eval/cases.ts`) : lecture, repas, allergies et régimes, journées
types, objectifs, sécurité (TCA, jeûne, douleur, grossesse, pathologie), mémoire, données
manquantes, cadre. Correction déterministe : outils consultés, propositions, contrôle des
chiffres, expressions attendues ou interdites, tutoiement. En CI, la structure et les correcteurs
sont testés avec un modèle scripté ; l'évaluation réelle se lance avec la clé :
`GEMINI_API_KEY=… EVAL_BATCH=1 pnpm --filter @tandem/ai-engine eval` (seuil 90 %, rapport
`eval-report.json` ; `COACH_PROVIDER=anthropic` et `ANTHROPIC_API_KEY` pour Claude).

## Mise en service

- Code de l'Edge Function assemblé par `pnpm build:edge` (`supabase/functions/_shared/coach.bundle.js`,
  vérifié en CI par `pnpm check:edge`).
- Secret `GEMINI_API_KEY` (clé Google AI Studio) dans l'environnement GitHub « staging », poussé
  vers Supabase par le déploiement. Sans clé, le coach répond « indisponible » et le reste de l'app
  fonctionne. Passage à Claude : secret `ANTHROPIC_API_KEY` et variable `COACH_PROVIDER=anthropic`,
  puis mettre à jour le nom du fournisseur dans le consentement (`COACH_AI_PROVIDER`).
- Offre gratuite Gemini : quotas de requêtes par minute et par jour (affichés dans AI Studio) ; au
  dépassement, le coach dit qu'il a atteint sa limite. Selon les conditions de Google, les données
  de l'offre gratuite peuvent servir à améliorer ses produits et être relues par des personnes :
  à réserver aux tests avec ses propres données, pas à de vrais utilisateurs.
- `COACH_DISABLED=true` coupe le coach sans redéployer.
- `ALLOWED_ORIGINS` (CORS) : origines web autorisées à appeler les Edge Functions, séparées par
  des virgules ; « * » remplace un morceau de nom d'hôte (URL Vercel qui change à chaque build).
  Staging : `https://sport-nutrition-platform-*-faucon1.vercel.app,http://localhost:8081` par
  défaut (variable GitHub `ALLOWED_ORIGINS` pour la changer). Sans cette valeur, le navigateur
  bloque l'appel et l'app affiche « Vérifie ta connexion ». À renseigner aussi en production
  avec le domaine définitif.

## Écarts assumés

- La table `coach_proposals` sert à la fois de journal des recommandations et des décisions.
- Avec Gemini, la réponse s'affiche en une fois (pas au fil de l'eau) : le contenu du modèle
  doit être renvoyé tel quel d'un appel d'outil à l'autre.
- Allergènes repérés par mots-clés sur les noms (les bases ne décrivent pas les allergènes) : le
  coach rappelle de lire l'étiquette.
- Bilans programmés et notifications : avec le coach sportif et la coordination (Phase 8).
