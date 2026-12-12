-- Résumé du matin : réglage et ville de la météo.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email) values
  ('f5000000-0000-4000-8000-00000000000a', 'matin@test.local');

select results_eq(
  $$ select notify_morning_summary, weather_place is null from public.user_preferences
     where user_id = 'f5000000-0000-4000-8000-00000000000a' $$,
  $$ values (true, true) $$,
  'résumé du matin actif par défaut, sans ville');

set local role authenticated;
set local request.jwt.claims = '{"sub": "f5000000-0000-4000-8000-00000000000a", "role": "authenticated"}';
select lives_ok(
  $$ update public.user_preferences set weather_place = 'Montpellier', weather_latitude = 43.61,
       weather_longitude = 3.88, notify_morning_summary = false $$,
  'la ville et le réglage s''enregistrent');
select throws_ok(
  $$ update public.user_preferences set weather_latitude = null $$, '23514', null,
  'ville et coordonnées vont ensemble');
select throws_ok(
  $$ update public.user_preferences set weather_latitude = 95 $$, '23514', null,
  'latitude hors bornes refusée');
select lives_ok(
  $$ update public.user_preferences set weather_place = null, weather_latitude = null,
       weather_longitude = null $$,
  'la ville peut être retirée');
select lives_ok(
  $$ update public.user_preferences set weather_use_location = true $$,
  'la météo peut suivre la position du téléphone');
reset role;

select * from finish();
rollback;
