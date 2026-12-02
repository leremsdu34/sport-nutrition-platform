# Module composition corporelle

Référence : cahier des charges V2 § 4 (poids déclaré) et § 6 (suivi), Phase 3 et Phase 5 « hors
périmètre » (historique du poids, composition sur la page Progression).

Règle de l'architecture : **le moteur calcule, Claude interprète, l'utilisateur décide**. Tous
les chiffres viennent de `@tandem/body-composition-engine` (fonctions pures, testées).

## Écrans (`apps/mobile/src/app/(app)/progression/`)

| Écran                                       | Contenu                                                                                                                                           |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Progression (`/progression`)                | carte « Poids et composition » : tendance, variation sur la période, masse grasse, courbe                                                         |
| Poids et composition (`/progression/corps`) | 4 semaines à 12 mois : tendance, dernière pesée, variation, rythme, courbe, repère selon l'objectif, composition, mensurations, cible, historique |
| Nouvelle mesure (`/progression/mesure`)     | date, poids, masse grasse et sa méthode, masse musculaire, tours de taille, hanches, poitrine, bras, cuisse                                       |
| Ma cible (`/progression/cible`)             | poids, masse grasse, tour de taille visés, échéance facultative                                                                                   |

La saisie rapide « Pesée » ouvre la nouvelle mesure ; le Profil (Informations) garde la pesée
simple et renvoie vers l'évolution.

## Calculs

- **body.weight_trend 1.0.0** : un poids par jour local (mesure d'appareil préférée à la saisie,
  moyenne des pesées du jour) ; tendance en moyenne mobile exponentielle (α = 0,1 par jour,
  ajusté aux jours sans pesée) ; rythme par moindres carrés sur 28 jours, en kg et en % du
  poids par semaine, à partir de 4 pesées étalées sur 10 jours.
- **body.composition 1.0.0** : masse grasse et masse maigre = poids × % de la même mesure ;
  variations uniquement entre mesures de **même méthode** (balance, plis, DEXA ne se comparent
  pas).
- **body.goal_progress 1.0.0** : rythme comparé à l'objectif principal du profil (perte de gras
  -0,25 à -1 %/sem., prise de muscle +0,1 à +0,5 %, recomposition et maintien ±0,25 %) ; écart à
  la cible depuis la tendance ; projection au rythme actuel (au plus 2 ans) ; rythme nécessaire
  pour l'échéance, signalé au-delà de 1 %/sem.

## Données

Migration `20261208143000_body_composition.sql` :

- `body_measurements` : colonnes `body_fat_pct`, `body_fat_method`, `muscle_mass_kg`,
  `waist_cm`, `hip_cm`, `chest_cm`, `arm_cm`, `thigh_cm` ; `weight_kg` devient facultatif (au
  moins une valeur).
- `body_composition_goals` : une ligne par utilisateur.
- Données de santé : consentement `health_data` (RLS), écritures journalisées sans contenu,
  effacement des mesures et des cibles au retrait du consentement.

## Import

Health Connect (Android) et fichiers FIT des balances importent poids **et masse grasse**
(migration `20261211100000_body_fat_import.sql`, détail dans `docs/integrations/README.md`) :
mesures « mesurées », méthode `smart_scale`, comparées seulement entre elles.

## Hors périmètre

- Import de la masse grasse depuis Apple Santé (avec le reste de HealthKit, compte Apple
  Developer requis).
- Lecture des tendances par le coach IA et règles de coordination (ex. perte trop rapide +
  fatigue).
