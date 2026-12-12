-- Onglet Progression : affichage, niveau et objectifs par activité, accès du propriétaire.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@test.local');

select is((select progression_layout from public.user_preferences
           where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'), 'feed',
  'affichage par défaut : fil de cartes');
select ok((select home_body_chart from public.user_preferences
           where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'), 'courbe du poids affichée par défaut sur l’accueil');
select ok(not (select weight_trend from public.user_preferences
               where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'), 'tendance masquée par défaut');

set local role authenticated;
set local request.jwt.claims to '{"sub": "aaaaaaaa-0000-0000-0000-00000000000a", "role": "authenticated"}';

select lives_ok(
  $$ insert into public.activity_progress_settings (sport, level) values ('running', 'intermediate') $$,
  'niveau course enregistré');

select lives_ok(
  $$ insert into public.activity_goals (sport, metric, target_value) values ('running', 'race_10k', 2880) $$,
  'objectif 10 km en 48 min');

select throws_ok(
  $$ insert into public.activity_goals (sport, metric, target_value) values ('running', 'race_10k', 2700) $$,
  '23505', null, 'un seul objectif par mesure');

select throws_ok(
  $$ insert into public.activity_goals (sport, metric, target_value) values ('strength_training', 'exercise_1rm', 100) $$,
  '23514', null, 'objectif de 1RM sans exercice refusé');

select throws_ok(
  $$ insert into public.activity_goals (sport, metric, target_value) values ('strength_training', 'race_5k', 1200) $$,
  '23514', null, 'temps de course refusé en musculation');

set local request.jwt.claims to '{"sub": "bbbbbbbb-0000-0000-0000-00000000000b", "role": "authenticated"}';
select is((select count(*)::int from public.activity_goals), 0,
  'les objectifs des autres restent invisibles');

select * from finish();
rollback;
