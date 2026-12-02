-- Le coach remplit l'application : plan alimentaire daté proposé, appliqué par la décision de
-- l'utilisateur, en une transaction, sans écraser un plan modifié depuis.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@test.local');

select is((select count(*)::int from public.algorithm_versions
           where (algorithm_id, version) in (('coach.nutrition_plan_validation', '1.0.0'),
                                             ('coach.nutrition_prompt', '1.2.0'),
                                             ('coach.sport_prompt', '1.2.0'))), 3,
  'versions du contrôle des plans et des prompts enregistrées');

insert into public.nutrition_day_types (id, user_id, name, category, energy_kcal, protein_g, carbs_g, fat_g, is_default)
values
  ('d2000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-00000000000a', 'Musculation', 'strength', 2400, 140, 280, 80, true),
  ('d2000000-0000-0000-0000-00000000000b', 'aaaaaaaa-0000-0000-0000-00000000000a', 'Course', 'running', 2700, 140, 360, 80, false),
  ('d2000000-0000-0000-0000-00000000000c', 'bbbbbbbb-0000-0000-0000-00000000000b', 'Repos B', 'rest', 2000, 120, 200, 70, true);
insert into public.nutrition_plan_days (id, user_id, local_date, day_type_id)
values ('a2000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-00000000000a', '2026-12-10',
        'd2000000-0000-0000-0000-00000000000a');
insert into public.nutrition_plan_items (id, user_id, plan_day_id, meal_slot, food_item_id, quantity, unit, grams, position)
values ('a3000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-00000000000a',
        'a2000000-0000-0000-0000-00000000000a', 'lunch',
        (select id from public.food_items where source_code = 'ciqual' order by external_id limit 1), 100, 'g', 100, 1);
insert into public.coach_conversations (id, user_id, coach, title) values
  ('c3000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-00000000000a', 'nutrition', 'Ma semaine');

create temporary table f on commit drop as
select (select id from public.food_items where source_code = 'ciqual' order by external_id limit 1)::text as f1,
       (select id from public.food_items where source_code = 'ciqual' order by external_id offset 1 limit 1)::text as f2;
grant select on f to authenticated;

insert into public.coach_proposals (id, user_id, conversation_id, coach, kind, validation_level, title, payload)
select v.id::uuid, 'aaaaaaaa-0000-0000-0000-00000000000a', 'c3000000-0000-0000-0000-00000000000a', 'nutrition',
       'nutrition_plan', v.level, v.title, v.payload
from f, lateral (values
  -- Deux jours : un nouveau jour, et le remplacement des repas déjà prévus le 10.
  ('e2000000-0000-0000-0000-000000000001', 'confirm_explicit', 'Semaine de course', jsonb_build_object('days', jsonb_build_array(
    jsonb_build_object('date', '2026-12-09', 'day_type_id', 'd2000000-0000-0000-0000-00000000000b', 'template_id', null,
      'notes', 'Fractionné à 18 h : collation 1 h avant.', 'replace_meals', false, 'base_updated_at', null, 'base_item_ids', '[]'::jsonb,
      'meals', jsonb_build_array(
        jsonb_build_object('meal_slot', 'lunch', 'meal_label', null, 'items', jsonb_build_array(
          jsonb_build_object('food_item_id', f.f1, 'recipe_id', null, 'grams', 150),
          jsonb_build_object('food_item_id', f.f2, 'recipe_id', null, 'grams', 80))),
        jsonb_build_object('meal_slot', 'pre_workout', 'meal_label', null, 'items', jsonb_build_array(
          jsonb_build_object('food_item_id', f.f2, 'recipe_id', null, 'grams', 40))))),
    jsonb_build_object('date', '2026-12-10', 'day_type_id', 'd2000000-0000-0000-0000-00000000000b', 'template_id', null,
      'notes', null, 'replace_meals', true, 'base_updated_at', now()::text,
      'base_item_ids', jsonb_build_array('a3000000-0000-0000-0000-00000000000a'),
      'meals', jsonb_build_array(
        jsonb_build_object('meal_slot', 'dinner', 'meal_label', null, 'items', jsonb_build_array(
          jsonb_build_object('food_item_id', f.f1, 'recipe_id', null, 'grams', 200)))))))),
  -- Remplacement fondé sur un état ancien des repas du 10 : refusé.
  ('e2000000-0000-0000-0000-000000000002', 'confirm', 'Dîner', jsonb_build_object('days', jsonb_build_array(
    jsonb_build_object('date', '2026-12-10', 'day_type_id', null, 'template_id', null, 'notes', null,
      'replace_meals', true, 'base_updated_at', now()::text, 'base_item_ids', '[]'::jsonb,
      'meals', jsonb_build_array(jsonb_build_object('meal_slot', 'dinner', 'meal_label', null, 'items',
        jsonb_build_array(jsonb_build_object('food_item_id', f.f2, 'recipe_id', null, 'grams', 100)))))))),
  -- Un plan disparu depuis la proposition : refusé.
  ('e2000000-0000-0000-0000-000000000003', 'confirm', 'Le 11', jsonb_build_object('days', jsonb_build_array(
    jsonb_build_object('date', '2026-12-11', 'day_type_id', 'd2000000-0000-0000-0000-00000000000a', 'template_id', null,
      'notes', null, 'replace_meals', false, 'base_updated_at', now()::text, 'base_item_ids', '[]'::jsonb,
      'meals', '[]'::jsonb)))),
  -- Ajout simple d'une collation le 12 (aucun plan ce jour-là).
  ('e2000000-0000-0000-0000-000000000004', 'confirm', 'Collation', jsonb_build_object('days', jsonb_build_array(
    jsonb_build_object('date', '2026-12-12', 'day_type_id', null, 'template_id', null, 'notes', null,
      'replace_meals', false, 'base_updated_at', null, 'base_item_ids', '[]'::jsonb,
      'meals', jsonb_build_array(jsonb_build_object('meal_slot', 'snack', 'meal_label', null, 'items',
        jsonb_build_array(jsonb_build_object('food_item_id', f.f2, 'recipe_id', null, 'grams', 30)))))))),
  -- Type de journée d'un autre compte : refusé par la base.
  ('e2000000-0000-0000-0000-000000000005', 'confirm', 'Type de B', jsonb_build_object('days', jsonb_build_array(
    jsonb_build_object('date', '2026-12-13', 'day_type_id', 'd2000000-0000-0000-0000-00000000000c', 'template_id', null,
      'notes', null, 'replace_meals', false, 'base_updated_at', null, 'base_item_ids', '[]'::jsonb, 'meals', '[]'::jsonb))))
) as v(id, level, title, payload);

-- ---------- En tant que B ----------
set local role authenticated;
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000000b", "role": "authenticated"}';
select throws_ok($$ select public.decide_coach_proposal('e2000000-0000-0000-0000-000000000001', 'accept', true) $$,
  'P0002', null, 'B ne peut pas appliquer le plan de A');

-- ---------- En tant que A ----------
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000000a", "role": "authenticated"}';
select throws_ok(
  $$ insert into public.coach_proposals (user_id, conversation_id, kind, validation_level, title, payload)
     values ('aaaaaaaa-0000-0000-0000-00000000000a', 'c3000000-0000-0000-0000-00000000000a',
             'nutrition_plan', 'confirm', 'Faux', '{}') $$,
  '42501', null, 'le client ne peut pas fabriquer un plan');
select throws_ok($$ select public.decide_coach_proposal('e2000000-0000-0000-0000-000000000001', 'accept') $$,
  '42501', null, 'un plan de plusieurs jours demande une confirmation explicite');
select is((public.decide_coach_proposal('e2000000-0000-0000-0000-000000000001', 'accept', true)) -> 'applied' ->> 'items', '4',
  'A accepte le plan : 4 lignes inscrites');
select results_eq(
  $$ select d.local_date::text, t.name, d.notes, count(i.id)::int
     from public.nutrition_plan_days d
     left join public.nutrition_day_types t on t.id = d.day_type_id
     left join public.nutrition_plan_items i on i.plan_day_id = d.id
     where d.local_date in ('2026-12-09', '2026-12-10')
     group by 1, 2, 3 order by 1 $$,
  $$ values ('2026-12-09', 'Course', 'Fractionné à 18 h : collation 1 h avant.', 3),
            ('2026-12-10', 'Course', null, 1) $$,
  'types de journée, note et repas inscrits au plan');
select is((select count(*)::int from public.nutrition_plan_items where id = 'a3000000-0000-0000-0000-00000000000a'),
  0, 'les repas déjà prévus le 10 sont remplacés');
select is((select meal_slot from public.nutrition_plan_items i join public.nutrition_plan_days d on d.id = i.plan_day_id
           where d.local_date = '2026-12-10'), 'dinner', 'le dîner proposé remplace le déjeuner');
select is((select count(*)::int from public.food_entries), 0, 'rien n''est ajouté au journal alimentaire');

select throws_ok($$ select public.decide_coach_proposal('e2000000-0000-0000-0000-000000000002', 'accept') $$,
  '40001', null, 'un remplacement fondé sur des repas qui ont changé est refusé');
select is((select count(*)::int from public.nutrition_plan_items i join public.nutrition_plan_days d on d.id = i.plan_day_id
           where d.local_date = '2026-12-10'), 1, 'le plan du 10 reste intact');
select throws_ok($$ select public.decide_coach_proposal('e2000000-0000-0000-0000-000000000003', 'accept') $$,
  '40001', null, 'un plan disparu depuis la proposition n''est pas recréé');

select lives_ok($$ select public.decide_coach_proposal('e2000000-0000-0000-0000-000000000004', 'accept') $$,
  'A accepte la collation du 12');
select results_eq(
  $$ select d.day_type_id is null, count(i.id)::int from public.nutrition_plan_days d
     join public.nutrition_plan_items i on i.plan_day_id = d.id where d.local_date = '2026-12-12' group by 1 $$,
  $$ values (true, 1) $$,
  'le jour est créé sans type de journée (le type par défaut s''applique)');

select throws_ok($$ select public.decide_coach_proposal('e2000000-0000-0000-0000-000000000005', 'accept') $$,
  '23503', null, 'un type de journée d''un autre compte est refusé');

select * from finish();
rollback;
