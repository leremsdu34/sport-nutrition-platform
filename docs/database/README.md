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

## Tests

`supabase/tests/database/` (pgTAP, 29 assertions) :

- garde-fous globaux : RLS activée partout, aucun droit pour `anon`, chaque table utilisateur a
  une politique, tables système fermées (s'appliquent automatiquement aux futures tables) ;
- isolation A/B : lecture, modification, réattribution, consentement pour autrui, statut forcé ;
- suppression de compte : cascade + journal d'audit anonymisé.

Les tables métier (sport, nutrition, corps, coach) arrivent avec leurs phases.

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
Table audit_logs { id bigint [pk] user_id uuid [ref: > auth.users.id] actor text action text }
```
