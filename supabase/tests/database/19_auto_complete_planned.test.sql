-- Séances prévues validées automatiquement par une activité synchronisée (Health Connect).
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@test.local');

-- B a aussi une course prévue ce jour-là : elle ne doit jamais être touchée.
set local role authenticated;
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-000000000002", "role": "authenticated"}';
insert into public.planned_sessions (id, sport, scheduled_on)
  values ('bbbbbbbb-1111-0000-0000-000000000001', 'running', '2026-12-08');

set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-000000000001", "role": "authenticated"}';
insert into public.user_consents (consent_type, document_version, granted) values
  ('integration_health_connect', '1.0', true), ('health_data', '1.0', true);
insert into public.planned_sessions (id, sport, scheduled_on, start_time) values
  ('aaaaaaaa-1111-0000-0000-000000000001', 'running', '2026-12-08', '07:00'),
  ('aaaaaaaa-1111-0000-0000-000000000002', 'running', '2026-12-08', '18:00'),
  ('aaaaaaaa-1111-0000-0000-000000000003', 'strength_training', '2026-12-09', null),
  ('aaaaaaaa-1111-0000-0000-000000000004', 'cycling', '2026-12-10', null);

-- Course synchronisée à 18 h 10 (heure de Paris) : la séance de 18 h est validée.
select public.import_health_data('health_connect', $${"activities": [
  {"action": "create", "external_id": "hc:a1", "sport": "running",
   "started_at": "2026-12-08T17:10:00Z", "duration_s": 2400}]}$$::jsonb);
select results_eq(
  $$ select planned_session_id from public.activities where external_id = 'hc:a1' $$,
  $$ values ('aaaaaaaa-1111-0000-0000-000000000002'::uuid) $$,
  'activité synchronisée rattachée à la séance prévue la plus proche en heure');
select results_eq(
  $$ select id::text, status::text from public.planned_sessions
     where scheduled_on = '2026-12-08' order by start_time $$,
  $$ values ('aaaaaaaa-1111-0000-0000-000000000001', 'planned'),
            ('aaaaaaaa-1111-0000-0000-000000000002', 'completed') $$,
  'la séance correspondante est réalisée, l''autre reste au planning');

-- Deuxième course le même jour : elle prend la séance encore libre.
select public.import_health_data('health_connect', $${"activities": [
  {"action": "create", "external_id": "hc:a2", "sport": "running",
   "started_at": "2026-12-08T19:30:00Z", "duration_s": 1800}]}$$::jsonb);
select is(
  (select status::text from public.planned_sessions where id = 'aaaaaaaa-1111-0000-0000-000000000001'),
  'completed', 'une seconde course valide la séance restante du jour');

-- Sport différent ou autre jour : rien n'est validé.
select public.import_health_data('health_connect', $${"activities": [
  {"action": "create", "external_id": "hc:a3", "sport": "running",
   "started_at": "2026-12-09T07:00:00Z", "duration_s": 1800}]}$$::jsonb);
select is(
  (select planned_session_id from public.activities where external_id = 'hc:a3'), null,
  'aucune séance du même sport ce jour-là : activité non rattachée');
select is(
  (select status::text from public.planned_sessions where id = 'aaaaaaaa-1111-0000-0000-000000000003'),
  'planned', 'la séance d''un autre sport reste prévue');

-- Saisie manuelle : pas de rattachement automatique.
insert into public.activities (sport, started_at, duration_s)
  values ('cycling', '2026-12-10T08:00:00Z', 3600);
select is(
  (select status::text from public.planned_sessions where id = 'aaaaaaaa-1111-0000-0000-000000000004'),
  'planned', 'une activité saisie à la main ne valide rien d''elle-même');

-- Fusion d'un import dans cette saisie manuelle : la séance prévue est validée.
select public.import_health_data('health_connect', jsonb_build_object('activities', jsonb_build_array(
  jsonb_build_object('action', 'merge', 'target_id',
    (select id from public.activities where sport = 'cycling'), 'external_id', 'hc:a4',
    'sport', 'cycling', 'started_at', '2026-12-10T08:00:00Z', 'duration_s', 3550))));
select is(
  (select status::text from public.planned_sessions where id = 'aaaaaaaa-1111-0000-0000-000000000004'),
  'completed', 'la fusion d''un import valide la séance prévue');

-- L'utilisateur délie une activité : elle n'est pas reliée à nouveau.
update public.activities set planned_session_id = null where external_id = 'hc:a1';
update public.activities set notes = 'ok' where external_id = 'hc:a1';
select is(
  (select planned_session_id from public.activities where external_id = 'hc:a1'), null,
  'une activité déliée par l''utilisateur reste déliée');

reset role;
select is(
  (select status::text from public.planned_sessions where id = 'bbbbbbbb-1111-0000-0000-000000000001'),
  'planned', 'la séance d''un autre utilisateur n''est jamais validée');

select * from finish();
rollback;
