-- Module composition corporelle : mesures complètes et cibles, sous consentement santé.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, email) values
  ('aaaaaaaa-1111-1111-1111-111111111111', 'a@test.local'),
  ('bbbbbbbb-2222-2222-2222-222222222222', 'b@test.local');

select ok((select count(*) = 3 from public.algorithm_versions where algorithm_id like 'body.%'),
  'versions des algorithmes de composition corporelle enregistrées');

-- ---------- En tant que A ----------
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-1111-1111-1111-111111111111", "role": "authenticated"}';

select throws_ok(
  $$ insert into public.body_measurements (waist_cm) values (82) $$,
  '42501', null, 'mesure refusée sans consentement santé');
select throws_ok(
  $$ insert into public.body_composition_goals (target_weight_kg) values (70) $$,
  '42501', null, 'cible refusée sans consentement santé');

insert into public.user_consents (consent_type, document_version, granted) values ('health_data', '1.0', true);

select lives_ok(
  $$ insert into public.body_measurements (measured_at, weight_kg, body_fat_pct, body_fat_method,
       muscle_mass_kg, waist_cm, hip_cm, chest_cm, arm_cm, thigh_cm)
     values ('2026-11-20T07:00:00Z', 78.4, 21.5, 'smart_scale', 58.2, 86, 98, 101, 34, 57) $$,
  'mesure complète acceptée');
select lives_ok(
  $$ insert into public.body_measurements (measured_at, waist_cm) values ('2026-11-27T07:00:00Z', 84.5) $$,
  'un tour de taille seul est une mesure valable');
select lives_ok(
  $$ insert into public.body_measurements (weight_kg) values (77.9) $$,
  'la pesée simple du profil reste possible');
select throws_ok(
  $$ insert into public.body_measurements (measured_at) values (now()) $$,
  '23514', null, 'mesure vide refusée');
select throws_ok(
  $$ insert into public.body_measurements (weight_kg, body_fat_pct) values (78, 80) $$,
  '23514', null, 'masse grasse bornée');
select throws_ok(
  $$ insert into public.body_measurements (weight_kg, body_fat_method) values (78, 'dexa') $$,
  '23514', null, 'une méthode sans masse grasse est refusée');
select throws_ok(
  $$ insert into public.body_measurements (weight_kg, muscle_mass_kg) values (60, 61) $$,
  '23514', null, 'la masse musculaire reste inférieure au poids');
select throws_ok(
  $$ insert into public.body_measurements (weight_kg, source_type, data_quality) values (78, 'garmin', 'measured') $$,
  '42501', null, 'le client ne déclare pas une mesure d''appareil');
select results_eq(
  $$ select count(*)::int, count(weight_kg)::int, max(data_quality::text) from public.body_measurements $$,
  $$ values (3, 2, 'declared') $$,
  'trois mesures déclarées, dont deux avec poids');

select lives_ok(
  $$ insert into public.body_composition_goals (target_weight_kg, target_waist_cm, target_date)
     values (74, 80, '2027-03-01') $$,
  'A fixe ses cibles');
select lives_ok(
  $$ update public.body_composition_goals set target_weight_kg = 73.5 $$,
  'A modifie sa cible de poids');
select throws_ok(
  $$ update public.body_composition_goals set target_weight_kg = null, target_waist_cm = null $$,
  '23514', null, 'une cible vide est refusée');
select throws_ok(
  $$ update public.body_composition_goals set user_id = 'bbbbbbbb-2222-2222-2222-222222222222' $$,
  '42501', null, 'le propriétaire d''une cible ne change pas');

-- ---------- En tant que B ----------
set local request.jwt.claims = '{"sub": "bbbbbbbb-2222-2222-2222-222222222222", "role": "authenticated"}';
insert into public.user_consents (consent_type, document_version, granted) values ('health_data', '1.0', true);
select is(
  (select count(*)::int from public.body_measurements) + (select count(*)::int from public.body_composition_goals),
  0, 'B ne voit ni les mesures ni les cibles de A');
select results_eq(
  $$ with d as (delete from public.body_composition_goals returning 1) select count(*)::int from d $$,
  $$ values (0) $$, 'B ne peut pas supprimer les cibles de A');

-- ---------- Retour à A : retrait du consentement ----------
set local request.jwt.claims = '{"sub": "aaaaaaaa-1111-1111-1111-111111111111", "role": "authenticated"}';
insert into public.user_consents (consent_type, document_version, granted) values ('health_data', '1.0', false);

reset role;
select is(
  (select count(*)::int from public.body_measurements where user_id = 'aaaaaaaa-1111-1111-1111-111111111111')
  + (select count(*)::int from public.body_composition_goals where user_id = 'aaaaaaaa-1111-1111-1111-111111111111'),
  0, 'retrait du consentement : mesures et cibles effacées');
select ok(
  (select count(*) >= 2 and bool_and(metadata::text !~* '73|84|21\.5')
   from public.audit_logs
   where user_id = 'aaaaaaaa-1111-1111-1111-111111111111'
     and target in ('body_measurements', 'body_composition_goals')),
  'écritures journalisées, sans leur contenu');

select * from finish();
rollback;
