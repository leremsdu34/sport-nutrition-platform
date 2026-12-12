-- Compléter un aliment du référentiel : valeurs propres à l'utilisateur, jamais sur une valeur connue.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-0000000000c1', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-0000000000c2', 'b@test.local');

-- Aliment CIQUAL sans fibres, choisi dans le référentiel chargé.
create temp table ref on commit drop as
  select id from public.food_items
  where owner_user_id is null and fiber_g is null and protein_g is not null
  limit 1;
grant select on ref to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-0000000000c1", "role": "authenticated"}';

select lives_ok(
  $$ insert into public.food_item_completions (food_item_id, fiber_g) select id, 2.5 from ref $$,
  'une valeur inconnue du référentiel se complète');
select is((select fiber_g::numeric from public.food_item_completions), 2.5::numeric, 'la valeur est gardée');
select throws_ok(
  $$ insert into public.food_item_completions (food_item_id, protein_g) select id, 10 from ref
     on conflict (user_id, food_item_id) do update set protein_g = excluded.protein_g $$,
  '23514', null, 'une valeur mesurée ne se remplace pas');
select lives_ok(
  $$ insert into public.food_item_completions (food_item_id, fiber_g) select id, 3 from ref
     on conflict (user_id, food_item_id) do update set food_item_id = excluded.food_item_id, fiber_g = excluded.fiber_g $$,
  'la complétion se corrige (upsert)');

insert into public.food_items (id, source_code, name) values
  ('aaaaaaaa-2222-0000-0000-000000000001', 'user', 'Galette maison');
select throws_ok(
  $$ insert into public.food_item_completions (food_item_id, fiber_g)
     values ('aaaaaaaa-2222-0000-0000-000000000001', 1) $$,
  '23503', null, 'un aliment personnel se modifie directement, pas par complétion');
select throws_ok(
  $$ insert into public.food_item_completions (food_item_id, fiber_g) select id, 200 from ref
     on conflict (user_id, food_item_id) do update set fiber_g = excluded.fiber_g $$,
  '23514', null, 'valeur hors limites refusée');

-- B ne voit pas la complétion de A et ne peut pas l'écrire pour A.
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-0000000000c2", "role": "authenticated"}';
select is_empty($$ select 1 from public.food_item_completions $$, 'complétions privées');
select throws_ok(
  $$ insert into public.food_item_completions (user_id, food_item_id, fiber_g)
     select 'aaaaaaaa-0000-0000-0000-0000000000c1', id, 1 from ref $$,
  '42501', null, 'impossible d''écrire pour un autre utilisateur');

select * from finish();
rollback;
