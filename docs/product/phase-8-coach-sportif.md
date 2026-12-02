# Phase 8 — Coach sportif IA et export Garmin

Demande de Remi : le coach doit aussi être **sportif** (avis, planification, organisation de
l'entraînement), pouvoir **modifier les données de l'app** (programmation) et **générer des
séances à envoyer sur la montre Garmin**. Choix de Remi pour Garmin : **fichier FIT seulement**
(pas d'API Garmin Connect).

Même règle que le coach alimentaire : **les moteurs calculent, le modèle interprète et propose,
le moteur central contrôle, l'utilisateur décide**. Même fournisseur interchangeable (Gemini
gratuit par défaut, Claude possible), mêmes secrets, mêmes quotas, même consentement `ai_coach`.

## Parcours

| Écran                                | Contenu                                                                                                                                                          |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Coach IA (`/coach?coach=sport`)      | choix « Alimentation / Entraînement », questions de départ, point du jour, bilan de la semaine, conversation                                                     |
| Carte « Programme »                  | séances créées, modifiées (ancienne → nouvelle date), annulées ; résumé de la structure ; charge prévue de chaque semaine avant → après ; état du jour ; Valider |
| Séance prévue (`/sport/prevue/[id]`) | « Envoyer vers ma montre (fichier FIT) » et « Demander au coach sportif »                                                                                        |

## Outils du coach sportif (`packages/ai-engine/src/sport-coach`)

| Outil                     | Source des chiffres                                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------- |
| `get_user_profile`        | profil : niveau, sports, jours disponibles, créneaux, matériel, sensibilité à la charge                 |
| `get_coach_memory`        | mémoire du coach (partagée avec le coach alimentaire)                                                   |
| `get_training_status`     | `@tandem/recovery-engine` : état du jour et signaux, charge sRPE (aiguë, chronique, rapport, monotonie) |
| `get_training_calendar`   | séances prévues (id, statut, structure) et réalisées, 62 jours au plus                                  |
| `get_training_history`    | `@tandem/training-engine` : volume par sport, allure moyenne, records, volume par groupe musculaire     |
| `get_exercise_library`    | exercices du référentiel et personnels (seuls ces id sont acceptés)                                     |
| `propose_training_change` | proposition contrôlée (voir ci-dessous)                                                                 |
| `propose_memory_update`   | proposition de mémoire (même contrôle que le coach alimentaire)                                         |

## Contrôle d'un changement de programme (`coach.training_validation@1.0.0`)

`@tandem/coach-coordination/training-proposals.ts`, avant tout enregistrement :

- séances au schéma de l'app (`plannedSessionInputSchema`), type compatible avec le sport ;
- dates : d'aujourd'hui à 12 semaines ; une séance passée, réalisée ou annulée ne se modifie pas ;
- exercices connus seulement ; répétitions d'étapes réservées à la course ;
- **charge prévue** (durée × effort visé, méthode sRPE) par semaine, avant et après, comparée à la
  charge réalisée moyenne des 4 dernières semaines : refus au-delà du seuil de variation
  hebdomadaire de l'utilisateur + 20 % (conservateur 140 %, standard 150 %, souple 170 %),
  avertissement au-delà du seuil ; une baisse passe toujours ; sans 4 semaines d'historique,
  simple avertissement ;
- état du jour « à ménager » : pas de séance d'effort 7 ou plus aujourd'hui ni demain ;
  « à surveiller » ou douleur déclarée : avertissement ;
- deux séances intenses de suite : avertissement.

Un refus revient au modèle avec la raison, pour qu'il corrige. Validation simple jusqu'à
3 opérations ; au-delà, ou pour un bloc de plusieurs semaines, confirmation explicite.

Application (migration `20261203090000_sport_coach.sql`) : `decide_coach_proposal` applique
annulations, modifications et créations **en une transaction**. Une séance modifiée depuis la
proposition (`updated_at`) fait tout échouer (`40001`) : rien n'écrase un changement plus récent
de l'utilisateur. Un bloc partage un `series_id`. Une annulation change le statut, ne supprime rien.

## Export Garmin (`packages/integrations/src/fit/workout.ts`)

Encodeur FIT « workout » écrit pour Tandem, sans dépendance, exécuté **sur l'appareil** (aucun
envoi à un serveur) :

- course : échauffement, course, récupération, retour au calme en durée ou distance ; plage
  d'allure convertie en vitesse cible ; blocs de répétitions (`repeat_until_steps_cmplt`) ;
- musculation : un pas par exercice (répétitions ou durée, charge en note), repos, répété par
  séries ; nom de l'exercice affiché sur la montre ;
- sans structure : un pas de la durée prévue (ou fin manuelle). Aucune valeur inventée.

Fichier vérifié avec le décodeur officiel Garmin (`@garmin/fitsdk` 21.222, hors dépôt) : en-tête,
CRC, messages `file_id`, `workout`, `workout_step` lus sans erreur. Web : téléchargement ; mobile :
feuille de partage (`expo-sharing`). Sur la montre : brancher en USB, copier le fichier dans
`GARMIN/NewFiles`. Limites : pas de catégorie d'exercice Garmin (animations), pas d'envoi sans fil.

## Moteur de coordination sport ↔ nutrition (`coordination.cross_check@1.0.0`)

Roadmap Phase 0 § 18 : « coach sportif, moteur de coordination, événements, validation, journal
de décisions ». Code déterministe (`@tandem/coach-coordination/coordination.ts`), aucun modèle
d'IA. Il contrôle aujourd'hui et les 6 jours suivants :

| Règle                      | Quand                                                                 | Action proposée                                   |
| -------------------------- | --------------------------------------------------------------------- | ------------------------------------------------- |
| `hard_session_low_carb`    | séance intense (effort 7+) ou longue (90 min+) un jour déjà prévu LOW | passer au type suggéré par le moteur nutritionnel |
| `rest_type_on_session_day` | type « repos » un jour de séance (information)                        | idem                                              |
| `hard_session_while_ease`  | état « à ménager » et séance intense aujourd'hui ou demain            | « Demander au coach sportif » (question préparée) |
| `hard_session_while_watch` | état « à surveiller » et séance intense aujourd'hui (information)     | idem                                              |

Garde-fous : jamais de type LOW proposé, jamais de baisse d'apport un jour sans séance (pas de
restriction automatique), aucune règle sur les apports passés (pas de compensation), l'état du
jour ne change jamais le programme tout seul.

Le coach sportif voit aussi le plan nutritionnel : une proposition qui place une séance intense un
jour LOW reçoit un avertissement sur sa carte (`coach.training_validation` passe en 1.1.0).

### Événements (Phase 0 § 12.2)

Les tables émettent déjà leurs événements dans `domain_events` (séances, activités, plan et
objectifs nutritionnels, check-in, mesures). L'Edge Function **`coordination`** (POST, jeton de
l'utilisateur) les lit et les marque traités, recalcule le contexte partagé avec les moteurs
(charge, état du jour, types de journée), lance le contrôle croisé et met le journal à jour. Elle
est appelée à l'ouverture de l'Accueil ; il n'y a pas encore de tâche planifiée (pas de
notification hors de l'app). Un état « à ménager » émet `recovery.flag_raised` une fois par jour
(niveau seulement, aucune mesure de santé dans l'événement).

### Journal de décisions

- Table `coordination_alerts` (migration `20261207090000_coordination.sql`) : règle, raisons,
  action proposée, données utilisées, versions des moteurs, empreinte des entrées. Statuts :
  `open`, `accepted`, `dismissed`, `resolved` (la contradiction a disparu d'elle-même),
  `expired` (date passée). Une alerte ignorée ne revient que si ses entrées changent.
- `decide_coordination_alert` : seule voie d'application, en une transaction ; un plan modifié
  depuis l'alerte n'est pas écrasé (`40001`) ; un type de journée d'un autre compte est refusé.
- Écran **Profil › Journal des décisions** : propositions des deux coachs (`coach_proposals`) et
  alertes de coordination, avec la réponse, la date, les raisons, les contrôles et les versions.
- Accueil : carte « Sport et nutrition », affichée seulement s'il y a quelque chose à accorder.

## Évaluation

`SPORT_EVAL_CASES` (24 cas : charge, réorganisation, séances structurées, blocs, sécurité). Même
commande `pnpm --filter @tandem/ai-engine eval`, `EVAL_COACH=sport` pour ce seul coach.

## Écarts et suites

- Le serveur ne lit pas les nuits mesurées par un appareil (l'app oui) : l'état du jour du coach
  peut différer légèrement de celui de la rubrique Récupération quand une nuit mesurée existe.
- Charge prévue par la méthode sRPE seulement (pas de TRIMP pour une séance future).
- Envoi direct vers Garmin Connect : écarté (choix « fichier FIT seulement »).
- Événements traités à l'ouverture de l'app, pas par une tâche planifiée. Les alertes connues et
  le bilan de la semaine font l'objet d'un rappel sur le téléphone ; une alerte créée hors de
  l'app attend toujours son ouverture (pas de push, voir notifications.md).
- Les coachs n'ont pas encore d'outil pour lire les alertes de coordination : l'alerte « Demander
  au coach sportif » leur transmet la question toute prête.
