# Phase 5 — Charge d'entraînement, récupération et progression

Référence : cahier des charges V2 § 3.1, § 6 et § 20 (Phase 5 : calcul de charge, analyse de
progression, récupération, fatigue, bilans) ; dossier Phase 0 § 11 (moteur de récupération).

Règle de l'architecture : **le moteur calcule, Claude interprète, l'utilisateur décide**. Tout ce
qui est chiffré ici vient de fonctions pures, testées, sans Supabase, React ni IA
(`@tandem/training-engine`, `@tandem/recovery-engine`). Le coach IA (Phase 8) lira ces résultats ;
il ne les recalculera pas.

## Écrans

| Écran                                       | Contenu                                                                                                                                                       |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Récupération (`/recuperation`)              | état du jour (favorable, à surveiller, à ménager) et règles qui l'expliquent, charge sRPE (8 semaines), TRIMP si FC, indicateurs, fatigue sur 14 jours        |
| Check-in (`/recuperation/checkin`)          | sommeil (durée, qualité), fatigue, stress, courbatures ; avec l'accord santé : FC de repos, VFC, douleur ; aujourd'hui, hier ou avant-hier                    |
| Bilan de la semaine (`/recuperation/bilan`) | faits chiffrés : volume, charge comparée aux 4 semaines précédentes, plan réalisé, moyennes du check-in, douleurs, séances sans RPE ; 8 semaines d'historique |
| Progression (`/progression`)                | 4, 12 ou 26 semaines comparées à la période précédente : volume, charge, course (allure, distance), exercices en progrès, volume par groupe musculaire        |
| Accueil                                     | carte « État du jour » (deux signaux principaux), lien vers le check-in                                                                                       |
| Activité                                    | charge sRPE de la séance, ou invitation à ajouter l'effort perçu                                                                                              |

La sensibilité des alertes (prudente, standard, souple) se règle en bas de l'écran Récupération.

## Charge (training.session_load 1.0.0)

- **session-RPE** = durée (min) × RPE CR-10, pour tous les sports. C'est la seule série qui
  s'additionne entre sports.
- **TRIMP de Banister** à partir de la FC moyenne, de la FC de repos (médiane des 30 derniers
  jours) et de la FC max (mesurée ou estimée par Tanaka) : toujours étiqueté « estimé ».
- **Tonnage** (kg) pour la musculation.
- Une ligne par séance et par méthode ; **les méthodes ne s'additionnent jamais**. Chaque série
  a ses propres indicateurs.
- Séance sans RPE : pas de sRPE, aucune valeur inventée ; elle apparaît dans « Séances à
  compléter ».

## Indicateurs (recovery.load_metrics 1.0.0)

Par méthode : charge aiguë (EWMA 7 j) et chronique (EWMA 28 j), rapport récente / habituelle
(après **28 jours** d'historique), monotonie et contrainte de Foster (7 jours), variation des
7 derniers jours par rapport aux 4 blocs précédents (après 35 jours).

## Lignes de base et état du jour (recovery.baselines, recovery.readiness 1.0.0)

- Comparaison à **soi-même** : moyenne des 7 derniers jours contre moyenne et écart-type des 60
  jours précédents (FC de repos et sommeil dès 14 jours, VFC dès 21 jours, en logarithme).
- Règles listées dans le résultat, chacune avec sa provenance (déclaré, mesuré, calculé) :
  fatigue 4 ou 5, stress et courbatures 4+, sommeil de mauvaise qualité, nuit courte ou dette
  de sommeil, FC de repos haute, VFC basse (les deux ensemble : à ménager), douleur 4 à 6 (à
  surveiller) ou 7+ (à ménager, avec invitation à consulter), hausse de charge, saut
  hebdomadaire, monotonie.
- Incohérences : charge qui monte et fatigue (ou FC de repos) qui se dégrade 3 jours de suite ;
  fatigue marquée 3 jours de suite alors que la charge baisse.
- **Pas de règle universelle rigide** : les seuils dépendent de la sensibilité choisie et, pour
  la charge, du 90e centile personnel des 12 dernières semaines (plafonné à +25 %).
- Sans check-in ni mesure du jour, pas d'état affiché : l'app invite au check-in.
- Le résultat suit l'enveloppe commune des moteurs (`EngineResult`) : algorithme et version,
  `inputsHash` (SHA-256 des entrées canoniques), qualité des données, complétude.

## Données

Migration `20261130230000_recovery.sql` :

- `daily_checkins` : un check-in par jour, déclaratif.
- `recovery_metrics` : FC de repos, VFC, douleur. **Données de santé** : consentement
  `health_data` (RLS), écritures journalisées sans contenu, effacées au retrait du
  consentement. Une ligne par jour et par source : la mesure d'un appareil (Phase 10) l'emporte
  sur la saisie manuelle ; la saisie manuelle est « déclarée ».
- `user_training_preferences.load_sensitivity`.
- RPC `save_checkin` (check-in et mesures du jour en une transaction).
- Six nouvelles versions d'algorithmes dans `algorithm_versions`.

## Écarts avec le dossier Phase 0

- **Pas de tables `training_loads` ni `daily_load_metrics`** : la charge est recalculée par les
  moteurs à partir des activités, ce qui garantit qu'elle ne diverge jamais de ses entrées. Le
  stockage (pour le coach et l'historique des recommandations) viendra avec les Edge Functions
  de la Phase 8, qui exécuteront les mêmes moteurs côté serveur.
- Rapport aigu/chronique affiché après **28 jours** au lieu de 14 : avant, la charge chronique
  (EWMA 28 j) est sous-estimée et le rapport gonflé.
- `sleep_records` et `fatigue_records` non créées : le sommeil et la fatigue déclarés vivent
  dans le check-in ; le sommeil mesuré arrivera avec les imports (Phase 10).
- Événement `recovery.flag_raised` non émis : les signaux sont calculés à l'affichage ; leur
  émission côté serveur arrivera avec le moteur de coordination (Phase 8).
- **Temps de récupération estimé** non affiché : il n'existe pas de méthode validée à partir des
  seules données déclarées. Celui d'une montre sera importé (et étiqueté) en Phase 10.

## Hors périmètre

- Notifications de rappel du check-in et du RPE manquant (module notifications).
- Poids et composition corporelle sur la page Progression (module dédié).
- Interprétation en langage naturel par le coach (Phase 8).
