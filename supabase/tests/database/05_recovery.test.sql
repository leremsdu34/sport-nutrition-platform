-- Phase 5 : check-ins quotidiens, mesures de récupération sous consentement santé, sensibilité.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

insert into auth.users (id, email) values
  ('88888888-8888-8888-8888-888888888888', 'a@test.local'),
  ('99999999-9999-9999-9999-999999999999', 'b@test.local');

select ok((select count(distinct algorithm_id) = 4 from public.algorithm_versions where algorithm_id like 'recovery.%'),
  'versions des algorithmes de récupération enregistrées');
select ok((select count(*) = 11 from public.algorithm_versions where algorithm_id like 'training.%'),
  'versions des algorithmes sportifs (charge, progression, analyse des séances, objectifs) enregistrées');

-- ---------- En tant que A ----------
set local role authenticated;
set local request.jwt.claims = '{"sub": "88888888-8888-8888-8888-888888888888", "role": "authenticated"}';

-- Sensibilité des alertes
select is((select load_sensitivity from public.user_training_preferences), 'standard',
  'sensibilité standard par défaut');
select lives_ok(
  $$ update public.user_training_preferences set load_sensitivity = 'conservative' $$,
  'A choisit une sensibilité prudente');
select throws_ok(
  $$ update public.user_training_preferences set load_sensitivity = 'aucune' $$,
  '23514', null, 'sensibilité inconnue refusée');

-- Check-in
select lives_ok(
  $$ select public.save_checkin('2026-11-30',
       '{"sleep_duration_min":420,"sleep_quality":4,"fatigue":2,"stress":3,"soreness":2}'::jsonb) $$,
  'A enregistre son check-in');
select lives_ok(
  $$ select public.save_checkin('2026-11-30', '{"sleep_duration_min":390,"fatigue":4}'::jsonb) $$,
  'refaire le check-in du jour le remplace');
select results_eq(
  $$ select count(*)::int, max(fatigue)::int, max(sleep_duration_min)::int, max(stress)::int,
            max(data_quality::text) from public.daily_checkins $$,
  $$ values (1, 4, 390, null::int, 'declared') $$,
  'un seul check-in par jour, déclaratif');
select throws_ok(
  $$ insert into public.daily_checkins (local_date, fatigue) values ('2026-11-29', 6) $$,
  '23514', null, 'échelle 1 à 5');
select throws_ok(
  $$ insert into public.daily_checkins (local_date) values ('2026-11-29') $$,
  '23514', null, 'check-in vide refusé');
select throws_ok(
  $$ insert into public.daily_checkins (local_date, fatigue, data_quality) values ('2026-11-28', 3, 'measured') $$,
  '42501', null, 'le client ne déclare pas une mesure');

-- Mesures de santé
select throws_ok(
  $$ select public.save_checkin('2026-11-30', '{"fatigue":3}'::jsonb, '{"resting_hr":52}'::jsonb) $$,
  '42501', null, 'FC de repos refusée sans consentement santé');
insert into public.user_consents (consent_type, document_version, granted) values ('health_data', '1.0', true);
select lives_ok(
  $$ select public.save_checkin('2026-11-30', '{"fatigue":3}'::jsonb,
       '{"resting_hr":52,"hrv_rmssd_ms":61.5,"pain_area":"knee","pain_level":3}'::jsonb) $$,
  'FC de repos, VFC et douleur acceptées avec consentement');
select results_eq(
  $$ select resting_hr::int, source_type::text, data_quality::text from public.recovery_metrics $$,
  $$ values (52, 'manual', 'declared') $$,
  'mesure manuelle = déclarée');
select throws_ok(
  $$ insert into public.recovery_metrics (local_date, pain_level) values ('2026-11-29', 5) $$,
  '23514', null, 'une douleur précise sa zone');
select throws_ok(
  $$ insert into public.recovery_metrics (local_date, resting_hr) values ('2026-11-29', 10) $$,
  '23514', null, 'FC de repos bornée');
select lives_ok(
  $$ select public.save_checkin('2026-11-30', '{"fatigue":3}'::jsonb, null) $$,
  'effacer la mesure manuelle du jour');
select is((select count(*)::int from public.recovery_metrics), 0, 'mesure manuelle effacée');
select lives_ok(
  $$ select public.save_checkin('2026-11-29', '{"fatigue":2}'::jsonb, '{"resting_hr":50}'::jsonb) $$,
  'nouvelle mesure');

-- ---------- En tant que B ----------
set local request.jwt.claims = '{"sub": "99999999-9999-9999-9999-999999999999", "role": "authenticated"}';
insert into public.user_consents (consent_type, document_version, granted) values ('health_data', '1.0', true);
select is(
  (select count(*)::int from public.daily_checkins) + (select count(*)::int from public.recovery_metrics),
  0, 'B ne voit ni les check-ins ni les mesures de A');
select results_eq(
  $$ with d as (delete from public.daily_checkins returning 1) select count(*)::int from d $$,
  $$ values (0) $$, 'B ne peut pas supprimer les check-ins de A');

-- ---------- Retour à A : retrait du consentement ----------
set local request.jwt.claims = '{"sub": "88888888-8888-8888-8888-888888888888", "role": "authenticated"}';
insert into public.user_consents (consent_type, document_version, granted) values ('health_data', '1.0', false);

reset role;
select is((select count(*)::int from public.recovery_metrics where user_id = '88888888-8888-8888-8888-888888888888'),
  0, 'retrait du consentement : mesures de récupération effacées');
select is((select count(*)::int from public.daily_checkins where user_id = '88888888-8888-8888-8888-888888888888'),
  2, 'retrait du consentement : les check-ins (ressenti) sont conservés');
select ok(
  (select count(*) >= 1 and bool_and(metadata::text !~* '52|knee')
   from public.audit_logs
   where user_id = '88888888-8888-8888-8888-888888888888' and target = 'recovery_metrics'),
  'écritures de mesures journalisées, sans leur contenu');

select * from finish();
