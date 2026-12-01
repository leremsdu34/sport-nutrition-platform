-- Coach sportif IA : changements de programme proposés, appliqués par la décision de l'utilisateur.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@test.local');

select is((select count(distinct algorithm_id)::int from public.algorithm_versions
           where algorithm_id in ('coach.sport_prompt', 'coach.training_validation')), 2,
  'versions du prompt sportif et des contrôles de programme enregistrées');

insert into public.planned_sessions (id, user_id, sport, title, scheduled_on, planned_duration_min, target_rpe, running_type)
values
  ('51000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'running', 'Fractionné',
   '2026-12-08', 50, 8, 'intervals'),
  ('51000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-00000000000a', 'running', 'Sortie longue',
   '2026-12-10', 90, 6, 'long_run'),
  ('51000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-00000000000a', 'tennis', 'Match',
   '2026-12-12', 90, 7, null);
insert into public.coach_conversations (id, user_id, coach, title) values
  ('c2000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-00000000000a', 'sport', 'Ma semaine');

insert into public.coach_proposals (id, user_id, conversation_id, coach, kind, validation_level, title, payload)
select v.id::uuid, 'aaaaaaaa-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-00000000000a', 'sport',
       'training_change', v.level, v.title, v.payload
from (values
  -- Déplacement du fractionné, annulation du match, nouvelle séance de renforcement.
  ('f1000000-0000-0000-0000-000000000001', 'confirm', 'Semaine allégée', jsonb_build_object(
    'block', false,
    'updates', jsonb_build_array(jsonb_build_object(
      'id', '51000000-0000-0000-0000-000000000001', 'base_updated_at', (now() + interval '1 minute')::text,
      'changes', jsonb_build_object('scheduled_on', '2026-12-09', 'target_rpe', 7,
        'structure', jsonb_build_array(
          jsonb_build_object('kind', 'warmup', 'duration_s', 900),
          jsonb_build_object('kind', 'repeat', 'times', 6, 'steps', jsonb_build_array(
            jsonb_build_object('kind', 'run', 'duration_s', 180, 'pace_min_s_per_km', 270, 'pace_max_s_per_km', 285),
            jsonb_build_object('kind', 'recovery', 'duration_s', 120))),
          jsonb_build_object('kind', 'cooldown', 'duration_s', 600))))),
    'cancels', jsonb_build_array(jsonb_build_object(
      'id', '51000000-0000-0000-0000-000000000003', 'base_updated_at', (now() + interval '1 minute')::text)),
    'creates', jsonb_build_array(jsonb_build_object(
      'sport', 'strength_training', 'title', 'Renforcement', 'scheduled_on', '2026-12-11',
      'start_time', '18:30', 'planned_duration_min', 40, 'planned_distance_m', null, 'target_rpe', 5,
      'running_type', null, 'strength_format', 'circuit', 'tennis_type', null,
      'structure', '[]'::jsonb, 'notes', null)))),
  -- Bloc de deux semaines.
  ('f1000000-0000-0000-0000-000000000002', 'confirm_explicit', 'Bloc 10 km', jsonb_build_object(
    'block', true, 'updates', '[]'::jsonb, 'cancels', '[]'::jsonb,
    'creates', (select jsonb_agg(jsonb_build_object(
      'sport', 'running', 'title', 'Footing', 'scheduled_on', d::date::text, 'start_time', null,
      'planned_duration_min', 45, 'planned_distance_m', null, 'target_rpe', 4, 'running_type', 'easy',
      'strength_format', null, 'tennis_type', null, 'structure', '[]'::jsonb, 'notes', null))
      from generate_series('2026-12-14'::date, '2026-12-27'::date, interval '3 days') d))),
  -- Proposition dépassée : la sortie longue a changé depuis.
  ('f1000000-0000-0000-0000-000000000003', 'confirm', 'Sortie longue raccourcie', jsonb_build_object(
    'block', false, 'creates', '[]'::jsonb, 'cancels', '[]'::jsonb,
    'updates', jsonb_build_array(jsonb_build_object(
      'id', '51000000-0000-0000-0000-000000000002', 'base_updated_at', '2000-01-01T00:00:00Z',
      'changes', jsonb_build_object('planned_duration_min', 70))))),
  -- Une séance d'un autre utilisateur n'est jamais touchée.
  ('f1000000-0000-0000-0000-000000000004', 'confirm', 'Séance de B', jsonb_build_object(
    'block', false, 'creates', '[]'::jsonb, 'updates', '[]'::jsonb,
    'cancels', jsonb_build_array(jsonb_build_object(
      'id', '52000000-0000-0000-0000-000000000001', 'base_updated_at', (now() + interval '1 minute')::text))))
) as v(id, level, title, payload);
insert into public.planned_sessions (id, user_id, sport, scheduled_on)
values ('52000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-00000000000b', 'running', '2026-12-08');

-- ---------- En tant que B ----------
set local role authenticated;
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000000b", "role": "authenticated"}';
select throws_ok($$ select public.decide_coach_proposal('f1000000-0000-0000-0000-000000000001', 'accept') $$,
  'P0002', null, 'B ne peut pas appliquer une proposition de A');

-- ---------- En tant que A ----------
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000000a", "role": "authenticated"}';
select throws_ok(
  $$ insert into public.coach_proposals (user_id, conversation_id, coach, kind, validation_level, title, payload)
     values ('aaaaaaaa-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-00000000000a', 'sport',
             'training_change', 'confirm', 'Faux', '{}') $$,
  '42501', null, 'le client ne peut pas fabriquer un changement de programme');

select is((public.decide_coach_proposal('f1000000-0000-0000-0000-000000000001', 'accept')) -> 'applied' ->> 'cancelled', '1',
  'A accepte le changement de programme');
select results_eq(
  $$ select scheduled_on::text, target_rpe::int, jsonb_array_length(structure), status::text
     from public.planned_sessions where id = '51000000-0000-0000-0000-000000000001' $$,
  $$ values ('2026-12-09', 7, 3, 'planned') $$,
  'la séance est déplacée et modifiée (structure comprise)');
select is((select planned_duration_min::int from public.planned_sessions where id = '51000000-0000-0000-0000-000000000001'),
  50, 'les champs non proposés restent inchangés');
select is((select status::text from public.planned_sessions where id = '51000000-0000-0000-0000-000000000003'),
  'cancelled', 'le match est annulé (pas supprimé)');
select results_eq(
  $$ select sport::text, strength_format::text, start_time::text, series_id is null
     from public.planned_sessions where title = 'Renforcement' $$,
  $$ values ('strength_training', 'circuit', '18:30:00', true) $$,
  'la nouvelle séance est créée');

select throws_ok($$ select public.decide_coach_proposal('f1000000-0000-0000-0000-000000000002', 'accept') $$,
  '42501', null, 'un bloc demande une confirmation explicite');
select lives_ok($$ select public.decide_coach_proposal('f1000000-0000-0000-0000-000000000002', 'accept', true) $$,
  'A accepte le bloc');
select results_eq(
  $$ select count(*)::int, count(distinct series_id)::int from public.planned_sessions where title = 'Footing' $$,
  $$ values (5, 1) $$,
  'les séances du bloc partagent une série');

select throws_ok($$ select public.decide_coach_proposal('f1000000-0000-0000-0000-000000000003', 'accept') $$,
  '40001', null, 'une proposition dépassée par une modification plus récente est refusée');
select is((select planned_duration_min::int from public.planned_sessions where id = '51000000-0000-0000-0000-000000000002'),
  90, 'la séance modifiée depuis reste intacte');
select is((select status from public.coach_proposals where id = 'f1000000-0000-0000-0000-000000000003'),
  'pending', 'la proposition refusée par le contrôle reste en attente');

select throws_ok($$ select public.decide_coach_proposal('f1000000-0000-0000-0000-000000000004', 'accept') $$,
  '40001', null, 'une séance d''un autre utilisateur ne peut pas être annulée');

reset role;
select is((select status::text from public.planned_sessions where id = '52000000-0000-0000-0000-000000000001'),
  'planned', 'la séance de B est intacte');
select is((select count(*)::int from public.domain_events where event_type = 'coach.proposal_decided'), 2,
  'chaque décision appliquée émet un événement');

select * from finish();
rollback;
