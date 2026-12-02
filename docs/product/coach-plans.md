# Le coach remplit l'application : plans datés et fichiers Garmin

Demande de Remi : le coach IA doit pouvoir modifier le planning, créer un plan d'entraînement et un
plan alimentaire en lien avec le calendrier, remplir l'application directement, et produire des
fichiers d'entraînement pour la montre Garmin.

Règle inchangée : **le coach propose une carte, le serveur contrôle, l'utilisateur valide ; une
carte validée s'inscrit directement dans l'app** (calendrier, plan nutritionnel), en une
transaction.

| Besoin                                    | Outil du coach                                      | Où ça s'inscrit                         |
| ----------------------------------------- | --------------------------------------------------- | --------------------------------------- |
| Modifier le planning, plan d'entraînement | coach sportif : `propose_training_change` (Phase 8) | séances prévues du calendrier           |
| Plan alimentaire lié au calendrier        | coach alimentaire : `propose_nutrition_plan`        | plan nutritionnel daté (pas le journal) |
| Fichiers pour la montre                   | carte d'un programme validé : « Pour ta montre »    | fichiers FIT créés sur l'appareil       |

## Plan alimentaire daté (`nutrition_plan`)

- Lecture : `get_nutrition_plan` (14 jours au plus) donne, par date, le type de journée prévu ou par
  défaut, le type suggéré par le moteur selon les séances, les séances, les repas déjà prévus et
  leurs totaux.
- Proposition : 1 à 14 dates (d'aujourd'hui à J+14), 150 lignes d'aliments au plus. Par date :
  type de journée, repas **ou** journée type copiée (`template_id`), ajout ou remplacement des
  repas déjà prévus, note.
- Contrôles (`coach.nutrition_plan_validation@1.0.0`, `@tandem/coach-coordination/nutrition-plan.ts`) :
  types de journée de l'utilisateur ; **pas de glucides bas un jour de séance intense (effort 7+)
  ou longue (90 min+)** ; valeurs recalculées par le moteur ; allergies, exclusions, régime ;
  journée complète (3 repas ou plus) au-dessus de 1 200 kcal ; avertissement pour un type
  « repos » un jour de séance et pour un remplacement de repas.
- Validation : simple jusqu'à 3 jours sans remplacement ; au-delà, confirmation explicite.
- Application (migration `20261209090000_coach_plans.sql`, `decide_coach_proposal`) : tout ou
  rien ; un jour dont le plan a changé depuis la proposition (date de mise à jour, lignes déjà
  prévues) fait tout échouer (`40001`). Rien n'est ajouté au journal alimentaire. Le moteur de
  coordination voit le changement (`nutrition.plan_changed`).

## Fichiers Garmin depuis la carte

Une carte « Programme » validée liste les séances créées ou modifiées encore prévues, avec un
bouton « FIT » par séance (et « Tout télécharger » sur le web). Même encodeur que la fiche de la
séance (`packages/integrations/src/fit/workout.ts`), fichier créé sur l'appareil. Sur la montre :
brancher en USB, copier dans `GARMIN/NewFiles`.

## Versions

| Élément                           | Version |
| --------------------------------- | ------- |
| `coach.nutrition_prompt`          | 1.2.0   |
| `coach.sport_prompt`              | 1.2.0   |
| `coach.nutrition_plan_validation` | 1.0.0   |

## Limites

- Un plan alimentaire se fonde sur les séances déjà au calendrier : valider d'abord le programme
  avec le coach sportif, puis demander le plan au coach alimentaire.
- Pas d'envoi sans fil vers Garmin Connect (choix « fichier FIT seulement »).
