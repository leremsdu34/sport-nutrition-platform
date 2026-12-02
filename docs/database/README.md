# Base de données

Conventions (Phase 0 § 5) : `user_id → auth.users on delete cascade`, RLS sur toutes les tables avec
`user_id = (select auth.uid())`, unités SI, `timestamptz` UTC, colonnes de traçabilité.

## Migration 0001 — fondations (`20261130120000_foundations.sql`)

| Table                         | Accès client                          | Rôle                                                   |
| ----------------------------- | ------------------------------------- | ------------------------------------------------------ |
| `user_profiles`               | lecture, modification (soi)           | profil 1-1, créé à l'inscription                       |
| `user_preferences`            | lecture, modification (soi)           | unités, langue, tutoiement, thème                      |
| `user_consents`               | lecture, ajout (soi), **append-only** | preuve des consentements RGPD                          |
| `user_consents_current` (vue) | lecture (soi)                         | dernier état de chaque consentement                    |
| `data_sources`                | complet (soi)                         | sources et priorités par métrique                      |
| `privacy_requests`            | lecture, demande (soi)                | export / suppression RGPD                              |
| `algorithm_versions`          | lecture                               | versions des moteurs                                   |
| `domain_events`               | aucun                                 | outbox d'événements                                    |
| `audit_logs`                  | aucun, append-only                    | accès sensibles ; anonymisé à la suppression du compte |

Types : `source_type`, `data_quality`, `validation_status`, `consent_type` (identiques aux
énumérations de `packages/domain`, vérifié par test).

## Migration 0002 — profil utilisateur (`20261130190000_user_profile.sql`)

| Table / fonction                   | Accès client                                   | Rôle                                                         |
| ---------------------------------- | ---------------------------------------------- | ------------------------------------------------------------ |
| `user_profiles` (+`sport_level`)   | lecture, modification (soi)                    | niveau sportif général                                       |
| `user_preferences` (+4 colonnes)   | lecture, modification (soi)                    | notifications, premier jour de la semaine                    |
| `user_goals`                       | complet (soi)                                  | objectifs multiples, `priority` 1..9 unique (différée)       |
| `set_user_goals(goal_type[])`      | exécution (connecté)                           | remplace la liste dans l'ordre, en une transaction           |
| `user_sports`                      | complet (soi)                                  | sport, niveau, séances/semaine, durée habituelle             |
| `user_training_preferences` (1-1)  | lecture, modification (soi)                    | jours ISO disponibles, créneaux, matériel                    |
| `user_nutrition_preferences` (1-1) | lecture, modification (soi)                    | régime, repas, horaires, cuisine, budget, goûts, exclusions  |
| `user_constraints`                 | complet (soi) ; **santé sous consentement**    | blessures, médical, allergies, intolérances, emploi du temps |
| `body_measurements`                | lecture, ajout, suppression ; **consentement** | poids déclaré (`data_quality = declared`)                    |
| `has_consent(consent_type)`        | exécution (connecté)                           | dernier état d'un consentement de l'appelant                 |

Types : `goal_type`, `sport_type`, `sport_level`, `constraint_category` ; les listes contrôlées
par `CHECK` (matériel, allergènes UE…) sont aussi vérifiées contre `packages/domain/src/profile.ts`.

Données de santé (art. 9 RGPD) : `user_constraints.is_health` (colonne générée) et
`body_measurements`. La RLS exige `has_consent('health_data')` en lecture comme en écriture ;
chaque écriture ajoute une ligne `health_data.write` dans `audit_logs` (catégorie, opération, jamais
le contenu) ; retirer le consentement efface ces données (`health_data.erased`).

Événements émis (`domain_events`, un par instruction, sans contenu) : `profile.goals_changed`,
`profile.sports_changed`, `profile.training_preferences_changed`,
`profile.nutrition_preferences_changed`, `profile.constraints_changed`, `body.measurement_changed`.

## Tests

`supabase/tests/database/` (pgTAP, 62 assertions) :

- garde-fous globaux : RLS activée partout, aucun droit pour `anon`, chaque table utilisateur a
  une politique, tables système fermées (s'appliquent automatiquement aux futures tables) ;
- isolation A/B : lecture, modification, réattribution, consentement pour autrui, statut forcé ;
- suppression de compte : cascade + journal d'audit anonymisé ;
- profil (Phase 3) : objectifs ordonnés, bornes, santé refusée sans consentement, effacement au
  retrait, journal sans contenu, isolation A/B.

Les tables métier (sport, nutrition, corps, coach) arrivent avec leurs phases.

## Intégrations santé (`20261201120000_health_integrations.sql`)

| Table / fonction                          | Accès client                                  | Rôle                                                                                             |
| ----------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `data_sources` (+2 colonnes)              | complet (soi)                                 | autorisations accordées sur l'appareil, dernière synchronisation                                 |
| `import_batches`                          | lecture (soi)                                 | historique des imports (compteurs, algorithme)                                                   |
| `activity_imports`                        | lecture (soi)                                 | lien activité ↔ séance source : identifiant externe, origine, résolution, valeurs d'avant fusion |
| `sleep_records`                           | lecture, suppression ; **consentement santé** | nuits mesurées (temps endormi, phases)                                                           |
| `recovery_metrics`, `body_measurements`   | inchangé (+`origin`, +`imported_at`, unicité) | mesures importées à côté des saisies                                                             |
| `import_health_data(source, lot, fuseau)` | exécution (connecté)                          | seule voie d'écriture des imports : provenance, idempotence, consentements                       |
| `delete_imported_data(source)`            | exécution (connecté)                          | supprime ce qu'une source a importé, restaure les saisies complétées                             |

## Sécurité et RGPD (`20261210090000_privacy.sql`)

| Fonction / changement                      | Accès client         | Rôle                                                                                 |
| ------------------------------------------ | -------------------- | ------------------------------------------------------------------------------------ |
| `export_my_data()`                         | exécution (connecté) | export JSON de toutes les tables liées au compte, fichiers, compte ; 5 par 24 h      |
| `handle_new_user` (+ documents légaux)     | —                    | `terms` et `privacy_policy` enregistrés depuis `legal_version` à l'inscription       |
| `audit_health_write`, `log_target_change`  | —                    | ne journalisent plus une suppression pendant la cascade de suppression du compte     |
| `audit_logs` append-only                   | —                    | sauf purge de conservation (`tandem.retention_purge`, local à la tâche quotidienne)  |
| `run_daily_maintenance()` (+ conservation) | aucun (service_role) | événements traités 90 j, audit 12 mois, demandes RGPD 12 mois, conversations 12 mois |

## Schéma (DBML)

```dbml
Table auth.users { id uuid [pk] }
Table user_profiles { user_id uuid [pk, ref: - auth.users.id] display_name text birth_date date height_m numeric biological_sex text timezone text onboarding_completed_at timestamptz }
Table user_preferences { user_id uuid [pk, ref: - auth.users.id] unit_system text locale text coach_tone text theme text reduce_motion bool }
Table user_consents { id uuid [pk] user_id uuid [ref: > auth.users.id] consent_type consent_type document_version text granted bool recorded_at timestamptz }
Table data_sources { id uuid [pk] user_id uuid [ref: > auth.users.id] source_type source_type label text metric_priorities jsonb is_active bool }
Table privacy_requests { id uuid [pk] user_id uuid [ref: > auth.users.id] kind text status text }
Table algorithm_versions { algorithm_id text [pk] version text [pk] description text }
Table domain_events { id bigint [pk] user_id uuid [ref: > auth.users.id] event_type text payload jsonb processed_at timestamptz }
Table user_goals { id uuid [pk] user_id uuid [ref: > auth.users.id] goal_type goal_type priority smallint }
Table user_sports { id uuid [pk] user_id uuid [ref: > auth.users.id] sport sport_type level sport_level sessions_per_week numeric usual_duration_min smallint }
Table user_training_preferences { user_id uuid [pk, ref: - auth.users.id] available_days smallint[] preferred_slots text[] equipment text[] }
Table user_nutrition_preferences { user_id uuid [pk, ref: - auth.users.id] diet text meals_per_day smallint meal_times text[] cooking_time_min smallint budget text habits text[] liked_foods text[] excluded_foods text[] nutrition_focus text[] }
Table user_constraints { id uuid [pk] user_id uuid [ref: > auth.users.id] category constraint_category is_health bool label text allergen text body_area text severity text }
Table body_measurements { id uuid [pk] user_id uuid [ref: > auth.users.id] measured_at timestamptz weight_kg numeric source_type source_type data_quality data_quality }
Table import_batches { id uuid [pk] user_id uuid [ref: > auth.users.id] source_type source_type label text created_count int merged_count int }
Table activity_imports { id uuid [pk] user_id uuid [ref: > auth.users.id] activity_id uuid batch_id uuid [ref: > import_batches.id] source_type source_type external_id text origin text resolution text previous jsonb }
Table sleep_records { id uuid [pk] user_id uuid [ref: > auth.users.id] local_date date asleep_min smallint source_type source_type external_id text }
Table audit_logs { id bigint [pk] user_id uuid [ref: > auth.users.id] actor text action text }
```
