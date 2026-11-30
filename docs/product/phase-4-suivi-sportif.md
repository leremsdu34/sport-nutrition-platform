# Phase 4 — Suivi sportif

Référence : cahier des charges V2 § 5 et § 20 (Phase 4 : course, musculation, tennis, bibliothèque
d'exercices, calendrier prévu/réalisé, historique). Saisie manuelle uniquement.

## Écrans (`apps/mobile/src/app/(app)/sport/`)

| Écran                 | Contenu                                                                          |
| --------------------- | -------------------------------------------------------------------------------- |
| Semaine (accueil)     | bande de 7 jours, séances prévues et activités, totaux de la semaine             |
| Calendrier            | vue mois, prévu/réalisé/annulé par jour                                          |
| Saisie d'une activité | sport, date et heure, durée, distance, effort perçu, fatigue, séries, FC, gêne   |
| Activité              | indicateurs calculés, zone de FC, séries, 1RM estimé, provenance des valeurs     |
| Planifier une séance  | création, modification, remplacement, étapes de course, exercices, récurrence    |
| Séance prévue         | réaliser, veille/lendemain/semaine suivante, remplacer, annuler, supprimer       |
| Historique            | 12 dernières semaines : durée, distance, séances                                 |
| Records               | 5 km, 10 km, semi, marathon, plus longue sortie, plus gros dénivelé, musculation |
| Exercices             | bibliothèque (≈ 40 exercices), filtres, exercices perso, progression             |

La carte de l'Accueil affiche la séance prévue du jour.

## Règles métier

- Stockage SI (secondes, mètres, kg) ; affichage métrique ou impérial.
- Date locale de l'activité calculée en base à partir de `started_at` et du fuseau.
- Lier une activité à une séance prévue la passe en « réalisée » ; supprimer l'activité (ou la
  délier) la remet au programme. Une séance prévue ne peut être liée qu'à une activité.
- À la saisie, une séance prévue du même sport et du même jour est proposée automatiquement.
- Séries de musculation réservées aux activités de musculation ; tempo sur 4 caractères (`3010`,
  `X` = explosif) ; échauffement exclu des séries de travail et du volume.
- FC et gêne sont des données de santé : enregistrées seulement avec le consentement santé,
  auditées, effacées au retrait du consentement.
- Récurrence hebdomadaire plafonnée à 26 semaines ; « supprimer la suite du programme » retire
  les occurrences futures non réalisées.
- Moteur `@tandem/training-engine`, algorithmes versionnés dans `algorithm_versions` :
  allure et vitesse, zones FC (FC max de Tanaka si non mesurée), volume, 1RM d'Epley (1 à 12
  rép.), records (tolérance de 3 % sur les distances), adhérence au plan.

## Écarts avec le dossier Phase 0

- Pas de tables `exercise_muscle_groups` ni `personal_records` : muscles secondaires en tableau
  sur `exercises`, records recalculés par le moteur à partir de l'historique.
- Enveloppe complète des résultats de moteur (`inputsHash`, explications) reportée en Phase 5.

## Hors périmètre de cette phase

- Imports Garmin, Strava, Apple Santé, Health Connect (Phase 10) ; les colonnes de traçabilité
  (`source_type`, `external_id`, `imported_at`) sont prêtes.
- Charge d’entraînement, fatigue et récupération (Phase 5, voir phase-5-charge-recuperation.md).
