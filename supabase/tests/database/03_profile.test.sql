-- Phase 3 : profil, objectifs, préférences, contraintes, données de santé sous consentement.
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

insert into auth.users (id, email) values
  ('44444444-4444-4444-4444-444444444444', 'a@test.local'),
  ('55555555-5555-5555-5555-555555555555', 'b@test.local');

select is((select count(*)::int from public.user_training_preferences
           where user_id in ('44444444-4444-4444-4444-444444444444', '55555555-5555-5555-5555-555555555555')),
          2, 'préférences d''entraînement créées à l''inscription');
select is((select count(*)::int from public.user_nutrition_preferences
           where user_id in ('44444444-4444-4444-4444-444444444444', '55555555-5555-5555-5555-555555555555')),
          2, 'préférences alimentaires créées à l''inscription');

-- ---------- En tant que A ----------
set local role authenticated;
set local request.jwt.claims = '{"sub": "44444444-4444-4444-4444-444444444444", "role": "authenticated"}';

-- Informations générales et paramètres
select lives_ok($$ update public.user_profiles set sport_level = 'intermediate', height_m = 1.78 $$,
  'A renseigne son niveau et sa taille');
select lives_ok($$ update public.user_preferences set notify_nutrition = false, week_starts_on = 7 $$,
  'A règle ses notifications');
select throws_ok($$ update public.user_preferences set week_starts_on = 3 $$, '23514', null,
  'premier jour de semaine : lundi ou dimanche');

-- Objectifs priorisés
select results_eq(
  $$ select goal_type::text, priority::int from public.set_user_goals(array['performance', 'fat_loss', 'mobility']::public.goal_type[]) $$,
  $$ values ('performance', 1), ('fat_loss', 2), ('mobility', 3) $$,
  'set_user_goals enregistre les objectifs dans l''ordre');
select results_eq(
  $$ select goal_type::text, priority::int from public.set_user_goals(array['mobility', 'performance']::public.goal_type[]) $$,
  $$ values ('mobility', 1), ('performance', 2) $$,
  'réordonner et retirer un objectif dans le même appel');
select throws_ok($$ select public.set_user_goals(array['endurance', 'endurance']::public.goal_type[]) $$,
  '22023', null, 'objectif en double refusé');
select throws_ok($$ insert into public.user_goals (goal_type, priority) values ('strength', 10) $$,
  '23514', null, 'priorité bornée à 9');
select is((select count(*)::int from public.user_goals), 2, 'A voit ses 2 objectifs');

-- Sports et préférences
select lives_ok(
  $$ insert into public.user_sports (sport, level, sessions_per_week, usual_duration_min)
     values ('running', 'intermediate', 3, 50), ('tennis', 'beginner', 1, 90) $$,
  'A déclare ses sports');
select throws_ok($$ insert into public.user_sports (sport) values ('running') $$, '23505', null,
  'un sport déclaré une seule fois');
select lives_ok(
  $$ update public.user_training_preferences
     set available_days = '{1,3,6}', preferred_slots = '{evening}', equipment = '{dumbbells,gym_access}' $$,
  'A renseigne disponibilités et matériel');
select throws_ok($$ update public.user_training_preferences set available_days = '{8}' $$, '23514', null,
  'jour de disponibilité invalide refusé');
select lives_ok(
  $$ update public.user_training_preferences
     set level_description = 'Run/walk 10 × 2 min, 16 min en continu au plus' $$,
  'A décrit son niveau (lu par les coachs)');
select throws_ok(
  $$ update public.user_training_preferences set level_description = repeat('x', 1001) $$, '23514', null,
  'niveau décrit borné à 1000 caractères');
select lives_ok(
  $$ update public.user_nutrition_preferences
     set diet = 'vegetarian', meals_per_day = 4, meal_times = '{07:30,12:30,16:30,20:00}',
         excluded_foods = '{coriandre}', nutrition_focus = '{more_protein}' $$,
  'A renseigne ses préférences alimentaires');
select throws_ok($$ update public.user_nutrition_preferences set meal_times = '{25:00}' $$, '23514', null,
  'horaire de repas invalide refusé');

-- Contraintes : non santé libre, santé sous consentement
select lives_ok(
  $$ insert into public.user_constraints (category, label) values ('schedule', 'Pas de sport le mardi') $$,
  'contrainte de vie sans consentement santé');
select throws_ok(
  $$ insert into public.user_constraints (category, label, allergen) values ('allergy', 'Arachide', 'peanuts') $$,
  '42501', null, 'allergie refusée sans consentement santé');
select throws_ok($$ insert into public.body_measurements (weight_kg) values (72.5) $$,
  '42501', null, 'poids refusé sans consentement santé');

insert into public.user_consents (consent_type, document_version, granted) values ('health_data', '1.0', true);
select ok(public.has_consent('health_data'), 'has_consent reflète le consentement accordé');
select lives_ok(
  $$ insert into public.user_constraints (category, label, allergen, severity) values ('allergy', 'Arachide', 'peanuts', 'severe') $$,
  'allergie acceptée avec consentement santé');
select lives_ok(
  $$ insert into public.user_constraints (category, label, body_area, starts_on) values ('injury', 'Tendinite', 'knee', '2026-11-01') $$,
  'blessure acceptée avec consentement santé');
select throws_ok(
  $$ insert into public.user_constraints (category, label, allergen) values ('schedule', 'x', 'milk') $$,
  '23514', null, 'allergène réservé aux allergies et intolérances');
select lives_ok($$ insert into public.body_measurements (weight_kg) values (72.5) $$, 'poids accepté avec consentement');
select throws_ok(
  $$ insert into public.body_measurements (weight_kg, data_quality) values (70, 'measured') $$,
  '42501', null, 'le client ne choisit pas la qualité de la donnée');
select throws_ok(
  $$ insert into public.user_constraints (user_id, category, label)
     values ('55555555-5555-5555-5555-555555555555', 'schedule', 'x') $$,
  '42501', null, 'A ne peut pas créer une contrainte pour B');

-- ---------- En tant que B ----------
set local request.jwt.claims = '{"sub": "55555555-5555-5555-5555-555555555555", "role": "authenticated"}';
select is(
  (select count(*)::int from public.user_goals) + (select count(*)::int from public.user_sports)
    + (select count(*)::int from public.user_constraints),
  0, 'B ne voit aucun objectif, sport ni contrainte de A');
select results_eq(
  $$ with u as (update public.user_nutrition_preferences set diet = 'vegan'
       where user_id = '44444444-4444-4444-4444-444444444444' returning 1)
     select count(*)::int from u $$,
  $$ values (0) $$, 'B ne peut pas modifier les préférences de A');
select throws_ok($$ select * from public.domain_events $$, '42501', null,
  'B ne lit pas les événements');

-- ---------- Retour à A : retrait du consentement ----------
set local request.jwt.claims = '{"sub": "44444444-4444-4444-4444-444444444444", "role": "authenticated"}';
insert into public.user_consents (consent_type, document_version, granted) values ('health_data', '1.0', false);

reset role;
select is(
  (select count(*)::int from public.user_constraints where user_id = '44444444-4444-4444-4444-444444444444' and is_health)
    + (select count(*)::int from public.body_measurements where user_id = '44444444-4444-4444-4444-444444444444'),
  0, 'retrait du consentement : données de santé effacées');
select is(
  (select count(*)::int from public.user_constraints where user_id = '44444444-4444-4444-4444-444444444444' and not is_health),
  1, 'retrait du consentement : contraintes de vie conservées');
select ok(
  (select count(*) >= 3 and bool_and(metadata::text !~* 'arachide|tendinite|72')
   from public.audit_logs
   where user_id = '44444444-4444-4444-4444-444444444444' and action like 'health_data.%'),
  'écritures de santé journalisées, sans leur contenu');
select ok(
  (select count(*) > 0 from public.domain_events
   where user_id = '44444444-4444-4444-4444-444444444444' and event_type = 'profile.goals_changed'),
  'événement profile.goals_changed émis');

select * from finish();
rollback;
