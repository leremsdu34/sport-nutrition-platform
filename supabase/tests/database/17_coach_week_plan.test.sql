-- Programmer la semaine avec le coach sportif : séances et types de journée (HIGH / MODERATE /
-- LOW) inscrits ensemble par la décision de l'utilisateur, sans écraser un type changé depuis.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@test.local');

select is((select count(*)::int from public.algorithm_versions
           where (algorithm_id, version) in (('coach.training_validation', '1.2.0'),
                                             ('coach.sport_prompt', '1.4.0'))), 2,
  'versions du contrôle des programmes et du prompt enregistrées');

insert into public.nutrition_day_types (id, user_id, name, category, carb_level, is_default) values
  ('d7000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-00000000000a', 'High', 'running', 'high', false),
  ('d7000000-0000-0000-0000-00000000000b', 'aaaaaaaa-0000-0000-0000-00000000000a', 'Moderate', 'strength', 'moderate', true),
  ('d7000000-0000-0000-0000-00000000000c', 'aaaaaaaa-0000-0000-0000-00000000000a', 'Low', 'rest', 'low', false),
  ('d7000000-0000-0000-0000-00000000000d', 'bbbbbbbb-0000-0000-0000-00000000000b', 'High B', 'running', 'high', true);
-- Le 15 a déjà un type (Moderate).
insert into public.nutrition_plan_days (id, user_id, local_date, day_type_id) values
  ('a7000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-00000000000a', '2026-12-15',
   'd7000000-0000-0000-0000-00000000000b');
insert into public.coach_conversations (id, user_id, coach, title) values
  ('c7000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-00000000000a', 'sport', 'Ma semaine');

insert into public.coach_proposals (id, user_id, conversation_id, coach, kind, validation_level, title, payload)
select v.id::uuid, 'aaaaaaaa-0000-0000-0000-00000000000a', 'c7000000-0000-0000-0000-00000000000a', 'sport',
       'training_change', v.level, v.title, v.payload
from (values
  -- Une séance le 15 et les types du 14 (nouveau jour) et du 15 (Moderate → High).
  ('f7000000-0000-0000-0000-000000000001', 'confirm', 'Semaine', jsonb_build_object(
    'block', false, 'updates', '[]'::jsonb, 'cancels', '[]'::jsonb,
    'creates', jsonb_build_array(jsonb_build_object(
      'sport', 'running', 'title', 'Fractionné', 'scheduled_on', '2026-12-15', 'start_time', null,
      'planned_duration_min', 60, 'planned_distance_m', null, 'target_rpe', 8,
      'running_type', 'intervals', 'strength_format', null, 'tennis_type', null,
      'structure', '[]'::jsonb, 'notes', null)),
    'day_types', jsonb_build_array(
      jsonb_build_object('date', '2026-12-14', 'day_type_id', 'd7000000-0000-0000-0000-00000000000c',
                         'base_day_type_id', null),
      jsonb_build_object('date', '2026-12-15', 'day_type_id', 'd7000000-0000-0000-0000-00000000000a',
                         'base_day_type_id', 'd7000000-0000-0000-0000-00000000000b')))),
  -- Fondée sur un type ancien du 15 : refusée, rien n'est appliqué (pas même la séance).
  ('f7000000-0000-0000-0000-000000000002', 'confirm', 'Ancien', jsonb_build_object(
    'block', false, 'updates', '[]'::jsonb, 'cancels', '[]'::jsonb,
    'creates', jsonb_build_array(jsonb_build_object(
      'sport', 'running', 'title', 'Footing', 'scheduled_on', '2026-12-16', 'start_time', null,
      'planned_duration_min', 40, 'planned_distance_m', null, 'target_rpe', 3,
      'running_type', 'easy', 'strength_format', null, 'tennis_type', null,
      'structure', '[]'::jsonb, 'notes', null)),
    'day_types', jsonb_build_array(
      jsonb_build_object('date', '2026-12-15', 'day_type_id', 'd7000000-0000-0000-0000-00000000000c',
                         'base_day_type_id', 'd7000000-0000-0000-0000-00000000000b')))),
  -- Un type d'un autre compte : refusé par la base.
  ('f7000000-0000-0000-0000-000000000003', 'confirm', 'Type de B', jsonb_build_object(
    'block', false, 'updates', '[]'::jsonb, 'cancels', '[]'::jsonb, 'creates', '[]'::jsonb,
    'day_types', jsonb_build_array(
      jsonb_build_object('date', '2026-12-17', 'day_type_id', 'd7000000-0000-0000-0000-00000000000d',
                         'base_day_type_id', null)))),
  -- Une ancienne carte, sans types de journée : toujours acceptée.
  ('f7000000-0000-0000-0000-000000000004', 'confirm', 'Sans types', jsonb_build_object(
    'block', false, 'updates', '[]'::jsonb, 'cancels', '[]'::jsonb,
    'creates', jsonb_build_array(jsonb_build_object(
      'sport', 'tennis', 'title', null, 'scheduled_on', '2026-12-18', 'start_time', null,
      'planned_duration_min', 90, 'planned_distance_m', null, 'target_rpe', 6,
      'running_type', null, 'strength_format', null, 'tennis_type', 'match',
      'structure', '[]'::jsonb, 'notes', null))))
) as v(id, level, title, payload);

-- ---------- En tant que B ----------
set local role authenticated;
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000000b", "role": "authenticated"}';
select throws_ok($$ select public.decide_coach_proposal('f7000000-0000-0000-0000-000000000001', 'accept') $$,
  'P0002', null, 'B ne peut pas appliquer la semaine de A');

-- ---------- En tant que A ----------
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000000a", "role": "authenticated"}';
select is((public.decide_coach_proposal('f7000000-0000-0000-0000-000000000001', 'accept')) -> 'applied' ->> 'day_types', '2',
  'A accepte : deux types de journée inscrits');
select results_eq(
  $$ select d.local_date::text, t.name from public.nutrition_plan_days d
     join public.nutrition_day_types t on t.id = d.day_type_id
     where d.local_date between '2026-12-14' and '2026-12-15' order by 1 $$,
  $$ values ('2026-12-14', 'Low'), ('2026-12-15', 'High') $$,
  'types de journée inscrits au plan alimentaire');
select is((select count(*)::int from public.planned_sessions where scheduled_on = '2026-12-15'), 1,
  'la séance est créée avec les types');

select throws_ok($$ select public.decide_coach_proposal('f7000000-0000-0000-0000-000000000002', 'accept') $$,
  '40001', null, 'un type changé depuis la proposition n''est pas réécrit');
select is((select count(*)::int from public.planned_sessions where scheduled_on = '2026-12-16'), 0,
  'tout ou rien : la séance de la carte refusée n''est pas créée');

select throws_ok($$ select public.decide_coach_proposal('f7000000-0000-0000-0000-000000000003', 'accept') $$,
  '23503', null, 'un type de journée d''un autre compte est refusé');

select is((public.decide_coach_proposal('f7000000-0000-0000-0000-000000000004', 'accept')) -> 'applied' ->> 'day_types', '0',
  'une carte sans types de journée reste acceptée');

select * from finish();
rollback;
