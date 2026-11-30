-- Phase 4 : suivi sportif (activités, exercices, séries, séances prévues, FC sous consentement).
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

insert into auth.users (id, email) values
  ('66666666-6666-6666-6666-666666666666', 'a@test.local'),
  ('77777777-7777-7777-7777-777777777777', 'b@test.local');

select ok((select count(*) >= 30 from public.exercises where user_id is null),
  'référentiel d''exercices chargé');
select ok((select count(*) >= 6 from public.algorithm_versions where algorithm_id like 'training.%'),
  'versions des algorithmes sportifs enregistrées');

-- ---------- En tant que A ----------
set local role authenticated;
set local request.jwt.claims = '{"sub": "66666666-6666-6666-6666-666666666666", "role": "authenticated"}';

-- Bibliothèque d'exercices
select ok((select count(*) >= 30 from public.exercises), 'A lit le référentiel');
select results_eq(
  $$ with u as (update public.exercises set name = 'x' where slug = 'push_up' returning 1)
     select count(*)::int from u $$,
  $$ values (0) $$, 'le référentiel n''est pas modifiable');
select throws_ok(
  $$ insert into public.exercises (slug, name, muscle_group) values ('mon_exo', 'Mon exo', 'core') $$,
  '42501', null, 'le client ne crée pas d''exercice du référentiel');
select lives_ok(
  $$ insert into public.exercises (name, muscle_group, required_equipment)
     values ('Gainage sur ballon', 'core', '{bodyweight}') $$,
  'A crée un exercice personnel');
select throws_ok(
  $$ insert into public.exercises (name, muscle_group) values ('x', 'neck') $$,
  '23514', null, 'groupe musculaire inconnu refusé');

-- Séances prévues
select lives_ok(
  $$ insert into public.planned_sessions (id, sport, title, scheduled_on, planned_duration_min, running_type, structure)
     values ('aaaaaaaa-0000-0000-0000-000000000001', 'running', 'Fractionné 10 x 400', '2026-12-01', 50, 'repetitions',
             '[{"kind":"warmup","duration_s":900},{"kind":"repeat","times":10,"steps":[{"kind":"run","distance_m":400},{"kind":"recovery","duration_s":90}]}]'),
            ('aaaaaaaa-0000-0000-0000-000000000002', 'tennis', 'Match', '2026-12-03', 90, null, '[]'),
            ('aaaaaaaa-0000-0000-0000-000000000003', 'strength_training', 'Haut du corps', '2026-12-04', 60, null, '[]') $$,
  'A programme trois séances');
select throws_ok(
  $$ insert into public.planned_sessions (sport, scheduled_on, running_type) values ('tennis', '2026-12-01', 'easy') $$,
  '23514', null, 'type de séance running réservé au running');
select throws_ok(
  $$ insert into public.planned_sessions (sport, scheduled_on, structure) values ('running', '2026-12-01', '{}') $$,
  '23514', null, 'structure : tableau attendu');
select lives_ok(
  $$ update public.planned_sessions set scheduled_on = '2026-12-02' where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$,
  'déplacer une séance');
select is(
  public.replace_planned_session('aaaaaaaa-0000-0000-0000-000000000002',
    '{"sport":"running","title":"Footing","scheduled_on":"2026-12-03","planned_duration_min":40,"running_type":"easy"}') is not null,
  true, 'remplacer une séance');
select results_eq(
  $$ select status::text, replaced_by_id is not null from public.planned_sessions where id = 'aaaaaaaa-0000-0000-0000-000000000002' $$,
  $$ values ('replaced', true) $$, 'la séance remplacée pointe vers la nouvelle');
select lives_ok(
  $$ update public.planned_sessions set status = 'cancelled' where id = 'aaaaaaaa-0000-0000-0000-000000000003' $$,
  'annuler une séance');

-- Activités
select lives_ok(
  $$ select public.save_activity(
       '{"sport":"running","started_at":"2026-12-01T23:30:00Z","timezone":"Europe/Paris","duration_s":2820,
         "distance_m":10000,"elevation_gain_m":85,"rpe":6,"running_type":"repetitions",
         "planned_session_id":"aaaaaaaa-0000-0000-0000-000000000001"}'::jsonb) $$,
  'A enregistre une sortie liée à la séance prévue');
select is((select local_date::text from public.activities where sport = 'running'), '2026-12-02',
  'date locale calculée dans le fuseau de l''activité');
select is((select status::text from public.planned_sessions where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  'completed', 'la séance prévue passe à réalisée');
select results_eq(
  $$ select source_type::text, data_quality::text from public.activities where sport = 'running' $$,
  $$ values ('manual', 'declared') $$, 'provenance : saisie manuelle déclarative');
select throws_ok(
  $$ insert into public.activities (sport, started_at, duration_s, data_quality)
     values ('running', now(), 600, 'measured') $$,
  '42501', null, 'le client ne choisit pas la qualité de la donnée');
select throws_ok(
  $$ insert into public.activities (sport, started_at, duration_s) values ('running', now(), 30) $$,
  '23514', null, 'durée minimale d''une minute');
select throws_ok(
  $$ select public.save_activity('{"sport":"running","started_at":"2026-12-05T10:00:00Z","duration_s":600}'::jsonb,
       '[{"exercise_id":"00000000-0000-0000-0000-000000000000","position":1,"set_number":1,"reps":10}]'::jsonb) $$,
  '22023', null, 'séries réservées à la musculation');

-- Musculation : séries
select lives_ok(
  $$ select public.save_activity(
       '{"sport":"strength_training","started_at":"2026-12-04T17:00:00Z","duration_s":3600,"rpe":7,"strength_format":"traditional"}'::jsonb,
       (select jsonb_agg(jsonb_build_object('exercise_id', e.id, 'position', 1, 'set_number', n, 'reps', 8, 'load_kg', 60, 'rest_s', 120, 'tempo', '3010'))
        from public.exercises e, generate_series(1, 3) n where e.slug = 'bench_press')) $$,
  'A enregistre une séance de musculation et ses séries');
select is((select count(*)::int from public.exercise_sets), 3, 'trois séries enregistrées');
select lives_ok(
  $$ select public.save_activity(
       '{"sport":"strength_training","started_at":"2026-12-04T17:00:00Z","duration_s":3600,"rpe":8}'::jsonb,
       (select jsonb_agg(jsonb_build_object('exercise_id', e.id, 'position', 1, 'set_number', 1, 'reps', 5, 'load_kg', 70))
        from public.exercises e where e.slug = 'bench_press'),
       null,
       (select id from public.activities where sport = 'strength_training')) $$,
  'modifier une séance remplace ses séries');
select is((select count(*)::int from public.exercise_sets), 1, 'séries remplacées');
select throws_ok(
  $$ insert into public.exercise_sets (activity_id, exercise_id, position, set_number, reps, tempo)
     select a.id, e.id, 2, 1, 10, 'lent' from public.activities a, public.exercises e
     where a.sport = 'strength_training' and e.slug = 'push_up' $$,
  '23514', null, 'tempo au format 3010');

-- Données de santé de l'activité
select throws_ok(
  $$ select public.save_activity('{"sport":"tennis","started_at":"2026-12-03T18:00:00Z","duration_s":5400,"tennis_type":"match"}'::jsonb,
       '[]'::jsonb, '{"avg_hr":145,"max_hr":182}'::jsonb) $$,
  '42501', null, 'FC refusée sans consentement santé');
insert into public.user_consents (consent_type, document_version, granted) values ('health_data', '1.0', true);
select lives_ok(
  $$ select public.save_activity('{"sport":"tennis","started_at":"2026-12-03T18:00:00Z","duration_s":5400,"tennis_type":"match","rpe":7,"fatigue_after":4}'::jsonb,
       '[]'::jsonb, '{"avg_hr":145,"max_hr":182,"discomfort_area":"elbow","discomfort_level":3}'::jsonb) $$,
  'FC et gêne acceptées avec consentement');
select throws_ok(
  $$ insert into public.activity_health (activity_id, avg_hr, max_hr)
     select id, 150, 140 from public.activities where sport = 'running' $$,
  '23514', null, 'FC max ≥ FC moyenne');

-- Délier l'activité remet la séance au planning
select lives_ok(
  $$ update public.activities set planned_session_id = null where sport = 'running' $$,
  'délier une activité');
select is((select status::text from public.planned_sessions where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  'planned', 'la séance revient au planning');

-- ---------- En tant que B ----------
set local request.jwt.claims = '{"sub": "77777777-7777-7777-7777-777777777777", "role": "authenticated"}';
select is(
  (select count(*)::int from public.activities) + (select count(*)::int from public.planned_sessions)
    + (select count(*)::int from public.exercise_sets) + (select count(*)::int from public.exercises where user_id is not null),
  0, 'B ne voit ni activité, ni séance, ni série, ni exercice personnel de A');
select throws_ok(
  $$ select public.save_activity('{"sport":"running","started_at":"2026-12-01T10:00:00Z","duration_s":600,
       "planned_session_id":"aaaaaaaa-0000-0000-0000-000000000001"}'::jsonb) $$,
  '23503', null, 'B ne peut pas lier une activité à une séance de A');
select throws_ok(
  $$ select public.save_activity('{"sport":"running","started_at":"2026-12-01T10:00:00Z","duration_s":600}'::jsonb, '[]'::jsonb, null,
       'aaaaaaaa-0000-0000-0000-000000000001') $$,
  'P0002', null, 'B ne peut pas modifier une activité de A');
select results_eq(
  $$ with d as (delete from public.planned_sessions returning 1) select count(*)::int from d $$,
  $$ values (0) $$, 'B ne peut pas supprimer les séances de A');

-- ---------- Retour à A : retrait du consentement ----------
set local request.jwt.claims = '{"sub": "66666666-6666-6666-6666-666666666666", "role": "authenticated"}';
insert into public.user_consents (consent_type, document_version, granted) values ('health_data', '1.0', false);

reset role;
select is((select count(*)::int from public.activity_health where user_id = '66666666-6666-6666-6666-666666666666'),
  0, 'retrait du consentement : FC et gênes effacées');
select is((select count(*)::int from public.activities where user_id = '66666666-6666-6666-6666-666666666666'),
  3, 'retrait du consentement : les activités sont conservées');
select ok(
  (select count(*) >= 1 and bool_and(metadata::text !~* '145|elbow')
   from public.audit_logs
   where user_id = '66666666-6666-6666-6666-666666666666' and target = 'activity_health'),
  'écritures de FC journalisées, sans leur contenu');
select ok(
  (select count(*) > 0 from public.domain_events
   where user_id = '66666666-6666-6666-6666-666666666666' and event_type = 'training.activity_changed'),
  'événement training.activity_changed émis');

select * from finish();
rollback;
