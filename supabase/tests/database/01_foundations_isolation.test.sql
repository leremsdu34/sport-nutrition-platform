-- Isolation entre utilisateurs A et B sur les tables de la migration 0001.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'a@test.local'),
  ('22222222-2222-2222-2222-222222222222', 'b@test.local');

-- Création automatique à l'inscription
select is((select count(*)::int from public.user_profiles), 2, 'un profil par utilisateur créé par trigger');
select is((select count(*)::int from public.user_preferences where coach_tone = 'tu'), 2, 'préférences par défaut : tutoiement');
select is((select count(*)::int from public.domain_events where event_type = 'user.created'), 2, 'événement user.created émis');

-- ---------- En tant que A ----------
set local role authenticated;
set local request.jwt.claims = '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';

select is((select count(*)::int from public.user_profiles), 1, 'A ne voit que son profil');
select results_eq(
  $$ with u as (update public.user_profiles set display_name = 'pirate'
       where user_id = '22222222-2222-2222-2222-222222222222' returning 1)
     select count(*)::int from u $$,
  $$ values (0) $$, 'A ne peut pas modifier le profil de B');
select results_eq(
  $$ with u as (update public.user_profiles set display_name = 'Alex' returning 1)
     select count(*)::int from u $$,
  $$ values (1) $$, 'A modifie son propre profil');
select throws_ok(
  $$ update public.user_profiles set user_id = '22222222-2222-2222-2222-222222222222' $$,
  '42501', null, 'A ne peut pas réattribuer son profil');
select throws_ok($$ delete from public.user_profiles $$, '42501', null, 'A ne peut pas supprimer son profil directement');

-- Consentements
select lives_ok(
  $$ insert into public.user_consents (consent_type, document_version, granted) values ('health_data', '1.0', true) $$,
  'A enregistre un consentement');
select throws_ok(
  $$ insert into public.user_consents (user_id, consent_type, document_version, granted)
     values ('22222222-2222-2222-2222-222222222222', 'ai_coach', '1.0', true) $$,
  '42501', null, 'A ne peut pas consentir pour B');
select throws_ok($$ update public.user_consents set granted = false $$, '42501', null, 'consentements non modifiables');
select throws_ok($$ delete from public.user_consents $$, '42501', null, 'consentements non supprimables');
select is((select granted from public.user_consents_current where consent_type = 'health_data'), true, 'vue de l''état courant');

-- Sources de données
select lives_ok(
  $$ insert into public.data_sources (source_type, label) values ('healthkit', 'Apple Santé') $$,
  'A ajoute une source');
select throws_ok(
  $$ insert into public.data_sources (user_id, source_type, label)
     values ('22222222-2222-2222-2222-222222222222', 'manual', 'x') $$,
  '42501', null, 'A ne peut pas créer une source pour B');

-- Demandes RGPD
select lives_ok($$ insert into public.privacy_requests (kind) values ('export') $$, 'A demande un export');
select throws_ok(
  $$ insert into public.privacy_requests (kind, status) values ('delete', 'completed') $$,
  '42501', null, 'A ne peut pas fixer le statut d''une demande');

-- Tables système
select throws_ok($$ select * from public.domain_events $$, '42501', null, 'domain_events inaccessible au client');
select throws_ok($$ select * from public.audit_logs $$, '42501', null, 'audit_logs inaccessible au client');

-- ---------- En tant que B ----------
set local request.jwt.claims = '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}';
select is(
  (select count(*)::int from public.user_consents) + (select count(*)::int from public.data_sources)
    + (select count(*)::int from public.privacy_requests),
  0, 'B ne voit aucune donnée de A');

select * from finish();
rollback;
