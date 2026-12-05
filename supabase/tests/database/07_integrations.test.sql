-- Intégrations santé : import (Health Connect, fichiers), idempotence, fusion, provenance,
-- consentements, sommeil mesuré, suppression des données d'une source.
begin;
create extension if not exists pgtap with schema extensions;
select plan(50);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@test.local');

select ok((select count(*) = 2 from public.algorithm_versions where algorithm_id like 'integrations.%'),
  'versions des algorithmes d''import enregistrées');

-- ---------- En tant que A ----------
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-000000000001", "role": "authenticated"}';

-- Lot de référence : une course Health Connect avec FC, une nuit, une FC de repos, une pesée.
create temp table hc_payload as select $${
  "activities": [{"action": "create", "external_id": "hc:run-1", "origin": "com.garmin.android.apps.connectmobile",
                  "source_sport": "hc:56", "sport": "running", "started_at": "2026-11-28T07:00:00Z",
                  "duration_s": 2700, "distance_m": 8123.4, "energy_kcal": 513, "avg_hr": 157, "max_hr": 171}],
  "sleep": [{"local_date": "2026-11-28", "started_at": "2026-11-27T22:30:00Z", "ended_at": "2026-11-28T06:00:00Z",
             "asleep_min": 435, "awake_min": 15, "deep_min": 120, "light_min": 195, "rem_min": 120,
             "external_id": "hc:n1", "origin": "com.garmin.android.apps.connectmobile"}],
  "daily": [{"local_date": "2026-11-28", "resting_hr": 50, "hrv_rmssd_ms": 61.2, "external_id": "hc:r1"}],
  "weights": [{"measured_at": "2026-11-28T06:30:00Z", "weight_kg": 71.23, "external_id": "hc:w1"}]
}$$::jsonb as p;
grant select on hc_payload to authenticated;

-- Consentements
select throws_ok(
  $$ select public.import_health_data('health_connect', (select p from hc_payload)) $$,
  '42501', 'consentement Health Connect requis', 'Health Connect refusé sans son consentement');
insert into public.user_consents (consent_type, document_version, granted)
  values ('integration_health_connect', '1.0', true);
select throws_ok(
  $$ select public.import_health_data('health_connect', (select p from hc_payload)) $$,
  '42501', 'consentement santé requis', 'Health Connect refusé sans consentement santé');
insert into public.user_consents (consent_type, document_version, granted)
  values ('health_data', '1.0', true);
select throws_ok(
  $$ select public.import_health_data('manual', '{}'::jsonb) $$,
  '22023', null, 'seules les sources d''import sont acceptées');
select throws_ok(
  $$ select public.import_health_data('health_connect', '{}'::jsonb, 'Mars/Olympus') $$,
  '22023', null, 'fuseau horaire inconnu refusé');

-- Import
select results_eq(
  $$ select (r->>'created')::int, (r->>'sleep')::int, (r->>'daily')::int, (r->>'weights')::int
     from (select public.import_health_data('health_connect', (select p from hc_payload)) r) x $$,
  $$ values (1, 1, 1, 1) $$,
  'premier import : activité, nuit, FC de repos et pesée');
select results_eq(
  $$ select sport::text, source_type::text, data_quality::text, external_id, imported_at is not null,
            energy_quality::text, local_date
     from public.activities $$,
  $$ values ('running', 'health_connect', 'measured', 'hc:run-1', true, 'estimated', '2026-11-28'::date) $$,
  'activité importée avec sa provenance (source, mesurée, identifiant, date d''import)');
select results_eq(
  $$ select avg_hr::int, max_hr::int, source_type::text, data_quality::text from public.activity_health $$,
  $$ values (157, 171, 'health_connect', 'measured') $$,
  'FC de la séance mesurée');
select results_eq(
  $$ select resolution, origin, source_sport from public.activity_imports $$,
  $$ values ('created', 'com.garmin.android.apps.connectmobile', 'hc:56') $$,
  'lien de traçabilité vers la séance source');
select results_eq(
  $$ select asleep_min::int, local_date, data_quality::text from public.sleep_records $$,
  $$ values (435, '2026-11-28'::date, 'measured') $$,
  'sommeil mesuré enregistré');
select results_eq(
  $$ select resting_hr::int, hrv_rmssd_ms, data_quality::text from public.recovery_metrics $$,
  $$ values (50, 61.2::numeric(5,1), 'measured') $$,
  'FC de repos et VFC mesurées');
select results_eq(
  $$ select weight_kg, source_type::text from public.body_measurements $$,
  $$ values (71.23::numeric(5,2), 'health_connect') $$,
  'pesée importée');
select results_eq(
  $$ select label, last_synced_at is not null from public.data_sources $$,
  $$ values ('Health Connect', true) $$,
  'source enregistrée avec sa dernière synchronisation');
select results_eq(
  $$ select created_count, sleep_count, daily_count, weight_count from public.import_batches $$,
  $$ values (1, 1, 1, 1) $$,
  'lot historisé');

-- Idempotence
select results_eq(
  $$ select (r->>'created')::int, (r->>'known')::int, (r->>'weights')::int
     from (select public.import_health_data('health_connect', (select p from hc_payload)) r) x $$,
  $$ values (0, 1, 0) $$,
  'réimporter le même lot ne crée rien');
select is((select count(*)::int from public.activities), 1, 'toujours une seule activité');
select is((select count(*)::int from public.sleep_records), 1, 'toujours une seule nuit');

-- Masse grasse : avec la pesée de la même balance, seule, ou arrivée après la pesée.
select results_eq(
  $$ select (r->>'weights')::int
     from (select public.import_health_data('health_connect', $j${"activities": [], "sleep": [], "daily": [],
       "weights": [
         {"measured_at": "2026-11-29T06:30:00Z", "weight_kg": 71.0, "body_fat_pct": 18.44, "external_id": "hc:w2"},
         {"measured_at": "2026-11-30T06:30:00Z", "weight_kg": null, "body_fat_pct": 18.9, "external_id": "hc:f3"}]}$j$::jsonb) r) x $$,
  $$ values (2) $$,
  'pesée avec masse grasse et masse grasse seule importées');
select results_eq(
  $$ select external_id, weight_kg, body_fat_pct, body_fat_method, data_quality::text
     from public.body_measurements where external_id in ('hc:w2', 'hc:f3') order by external_id $$,
  $$ values ('hc:f3', null::numeric(5,2), 18.9::numeric(4,1), 'smart_scale', 'measured'),
            ('hc:w2', 71.00::numeric(5,2), 18.4::numeric(4,1), 'smart_scale', 'measured') $$,
  'masse grasse mesurée par la balance, arrondie au dixième');
select results_eq(
  $$ select (r->>'weights')::int
     from (select public.import_health_data('health_connect', $j${"activities": [], "sleep": [], "daily": [],
       "weights": [{"measured_at": "2026-11-28T06:30:00Z", "weight_kg": 71.23, "body_fat_pct": 19.2, "external_id": "hc:w1"}]}$j$::jsonb) r) x $$,
  $$ values (1) $$,
  'masse grasse arrivée après coup : la pesée déjà importée la reçoit');
select results_eq(
  $$ select weight_kg, body_fat_pct, (select count(*)::int from public.body_measurements)
     from public.body_measurements where external_id = 'hc:w1' $$,
  $$ values (71.23::numeric(5,2), 19.2::numeric(4,1), 3) $$,
  'aucune mesure en double');
select results_eq(
  $$ select (r->>'weights')::int
     from (select public.import_health_data('health_connect', $j${"activities": [], "sleep": [], "daily": [],
       "weights": [{"measured_at": "2026-11-28T06:30:00Z", "weight_kg": 71.23, "body_fat_pct": 25, "external_id": "hc:w1"}]}$j$::jsonb) r) x $$,
  $$ values (0) $$,
  'une masse grasse déjà importée n''est pas réécrite');

-- Pas du jour : seuls, ou ajoutés à la FC de repos déjà importée ; le total le plus récent l'emporte.
select results_eq(
  $$ select (r->>'daily')::int
     from (select public.import_health_data('health_connect', $j${"activities": [], "sleep": [], "weights": [],
       "daily": [
         {"local_date": "2026-11-28", "resting_hr": null, "hrv_rmssd_ms": null, "steps": 8000, "external_id": "hc:steps:2026-11-28"},
         {"local_date": "2026-11-29", "resting_hr": null, "hrv_rmssd_ms": null, "steps": 4321, "external_id": "hc:steps:2026-11-29"}]}$j$::jsonb) r) x $$,
  $$ values (2) $$,
  'pas importés, seuls ou avec la FC de repos du jour');
select results_eq(
  $$ select local_date::text, resting_hr::int, steps from public.recovery_metrics order by local_date $$,
  $$ values ('2026-11-28', 50, 8000), ('2026-11-29', null::int, 4321) $$,
  'pas ajoutés sans effacer la FC de repos ni créer de doublon');

-- Le client ne peut pas écrire lui-même une mesure importée.
select throws_ok(
  $$ insert into public.sleep_records (local_date, started_at, ended_at, asleep_min, source_type, external_id)
     values ('2026-11-29', '2026-11-28T22:00:00Z', '2026-11-29T06:00:00Z', 400, 'health_connect', 'x') $$,
  '42501', null, 'pas d''écriture directe du sommeil');
select throws_ok(
  $$ insert into public.activity_imports (source_type, external_id, started_at, duration_s, resolution)
     values ('health_connect', 'x', now(), 600, 'created') $$,
  '42501', null, 'pas d''écriture directe des liens d''import');
select throws_ok(
  $$ update public.activities set source_type = 'manual' $$,
  '42501', null, 'la provenance d''une activité ne se modifie pas');
select lives_ok(
  $$ update public.activities set rpe = 6, notes = 'bonnes jambes' $$,
  'l''utilisateur complète une activité importée (effort perçu, notes)');

-- Fusion avec une saisie manuelle
select lives_ok(
  $$ select public.save_activity(
       '{"sport":"running","started_at":"2026-11-29T17:05:00Z","duration_s":2400,"distance_m":7500,"rpe":7,"notes":"fractionné"}'::jsonb,
       '[]'::jsonb, '{"avg_hr":150}'::jsonb) $$,
  'A saisit une course à la main');
create temp table manual_id as select id from public.activities where source_type = 'manual';
grant select on manual_id to authenticated;
select results_eq(
  $$ select (r->>'merged')::int from (select public.import_health_data('file_import', jsonb_build_object(
       'activities', jsonb_build_array(jsonb_build_object(
         'action', 'merge', 'target_id', (select id from manual_id), 'external_id', 'fit:1-2:0',
         'sport', 'running', 'started_at', '2026-11-29T17:00:00Z', 'duration_s', 2650,
         'distance_m', 8010.5, 'elevation_gain_m', 42, 'avg_cadence_spm', 172, 'energy_kcal', 520,
         'avg_hr', 158, 'max_hr', 181))), 'Europe/Paris', 'seance.fit') r) x $$,
  $$ values (1) $$,
  'un fichier FIT complète la saisie manuelle');
select results_eq(
  $$ select duration_s, distance_m, avg_cadence_spm::int, rpe::int, notes, source_type::text,
            data_quality::text
     from public.activities where id = (select id from manual_id) $$,
  $$ values (2650, 8010.5::numeric(9,1), 172, 7, 'fractionné', 'manual', 'measured') $$,
  'mesures remplacées, effort perçu et notes conservés, origine manuelle gardée');
select results_eq(
  $$ select avg_hr::int, max_hr::int, source_type::text from public.activity_health
     where activity_id = (select id from manual_id) $$,
  $$ values (158, 181, 'file_import') $$,
  'FC mesurée remplace la FC déclarée');
select results_eq(
  $$ select (previous->>'duration_s')::int, (previous->>'distance_m')::numeric from public.activity_imports
     where resolution = 'merged' $$,
  $$ values (2400, 7500.0::numeric) $$,
  'valeurs d''avant fusion conservées pour restauration');

-- Ignorer un doublon
select results_eq(
  $$ select (r->>'ignored')::int from (select public.import_health_data('health_connect',
       jsonb_build_object('activities', jsonb_build_array(jsonb_build_object(
         'action', 'ignore', 'target_id', (select id from manual_id), 'external_id', 'hc:dup',
         'sport', 'running', 'started_at', '2026-11-29T17:00:00Z', 'duration_s', 2600)))) r) x $$,
  $$ values (1) $$,
  'doublon ignoré et mémorisé');
select is((select count(*)::int from public.activities), 2, 'aucune activité créée pour un doublon ignoré');

-- ---------- En tant que B (aucun consentement santé) ----------
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-000000000002", "role": "authenticated"}';
select results_eq(
  $$ select (r->>'created')::int, (r->>'skipped_health')::int from (select public.import_health_data('file_import',
       '{"activities":[{"action":"create","external_id":"fit:9-9:0","sport":"cycling","started_at":"2026-11-25T10:00:00Z","duration_s":3600,"avg_hr":130}],
         "weights":[{"measured_at":"2026-11-25T07:00:00Z","weight_kg":70,"external_id":"fit:w"}]}'::jsonb) r) x $$,
  $$ values (1, 2) $$,
  'fichier sans consentement santé : activité importée, FC et pesée écartées et comptées');
select is((select count(*)::int from public.activities where source_type = 'file_import'), 1,
  'B voit sa seule activité importée');
select is((select count(*)::int from public.activity_imports), 1, 'B ne voit que ses liens d''import');
select is((select count(*)::int from public.import_batches), 1, 'B ne voit que son historique');
select throws_ok(
  $$ select public.import_health_data('file_import', jsonb_build_object('activities', jsonb_build_array(
       jsonb_build_object('action', 'merge', 'target_id', (select id from manual_id), 'external_id', 'fit:x',
         'sport', 'running', 'started_at', '2026-11-29T17:00:00Z', 'duration_s', 2600)))) $$,
  '23503', null, 'B ne peut pas fusionner dans une activité de A');
select results_eq(
  $$ select (d->>'activities')::int from public.delete_imported_data('file_import') d $$,
  $$ values (1) $$,
  'B supprime ses propres imports de fichiers');

-- ---------- Retour à A : suppression des données d'une source ----------
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-000000000001", "role": "authenticated"}';
select is((select count(*)::int from public.activities), 2, 'les activités de A sont intactes');
select results_eq(
  $$ select (d->>'activities')::int, (d->>'restored')::int
     from public.delete_imported_data('file_import') d $$,
  $$ values (0, 1) $$,
  'fichiers : la saisie complétée est restaurée');
select results_eq(
  $$ select duration_s, distance_m, avg_cadence_spm, rpe::int, data_quality::text
     from public.activities where id = (select id from manual_id) $$,
  $$ values (2400, 7500.0::numeric(9,1), null::smallint, 7, 'declared') $$,
  'la saisie manuelle retrouve ses valeurs');
select is((select count(*)::int from public.activity_health where source_type = 'file_import'), 0,
  'FC apportée par la source effacée');

-- Retrait du consentement santé : le sommeil mesuré est effacé avec les autres données de santé.
insert into public.user_consents (consent_type, document_version, granted) values ('health_data', '1.0', false);
reset role;
select is((select count(*)::int from public.sleep_records
           where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 0,
  'retrait du consentement santé : sommeil mesuré effacé');
set local role authenticated;
select results_eq(
  $$ select (d->>'activities')::int from public.delete_imported_data('health_connect') d $$,
  $$ values (1) $$,
  'Health Connect : activités importées supprimées');
reset role;
select is(
  (select count(*)::int from public.activity_imports where user_id = 'aaaaaaaa-0000-0000-0000-000000000001')
  + (select count(*)::int from public.import_batches where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  0, 'plus aucune trace des imports de A');
select is((select count(*)::int from public.activities where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  1, 'seule la saisie manuelle reste');
select ok(
  (select bool_and(regexp_replace(metadata::text, '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}', '', 'gi') !~* '8123|157|435|71\.23') from public.audit_logs
   where action like 'integration.%'),
  'journal des imports sans contenu de santé');

select * from finish();
rollback;
