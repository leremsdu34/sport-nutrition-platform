-- Bilan après une séance : synthèse 'session' du coach entraînement, séance analysée tracée
-- sur le message, lien effacé avec la séance.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@test.local');

select is((select count(*)::int from public.algorithm_versions
           where (algorithm_id, version) = ('coach.session_brief', '1.0.0')), 1,
  'version du bilan après séance enregistrée');

insert into public.activities (id, user_id, sport, started_at, duration_s) values
  ('ac000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-00000000000a', 'running',
   '2026-12-10T17:00:00Z', 3780);

select lives_ok(
  $$ insert into public.coach_conversations (id, user_id, coach, title, origin, brief, brief_date) values
     ('c9000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-00000000000a', 'sport',
      'Analyse des séances du 10 décembre', 'auto_daily', 'session', '2026-12-10') $$,
  'analyse de séance : conversation du coach entraînement');

select throws_ok(
  $$ insert into public.coach_conversations (user_id, coach, title, origin, brief, brief_date) values
     ('aaaaaaaa-0000-0000-0000-00000000000a', 'nutrition', 'x', 'auto_daily', 'session', '2026-12-11') $$,
  '23514', null, 'l’analyse de séance revient au coach entraînement');

select lives_ok(
  $$ insert into public.coach_messages (user_id, conversation_id, role, content, status, automatic, activity_id) values
     ('aaaaaaaa-0000-0000-0000-00000000000a', 'c9000000-0000-0000-0000-00000000000a', 'assistant',
      'Analyse.', 'complete', true, 'ac000000-0000-0000-0000-00000000000a') $$,
  'message rattaché à la séance analysée');

delete from public.activities where id = 'ac000000-0000-0000-0000-00000000000a';
select is((select count(*)::int from public.coach_messages
           where conversation_id = 'c9000000-0000-0000-0000-00000000000a' and activity_id is null), 1,
  'séance supprimée : l’analyse reste, sans lien');

select throws_ok(
  $$ insert into public.coach_messages (user_id, conversation_id, role, content, status, activity_id) values
     ('aaaaaaaa-0000-0000-0000-00000000000a', 'c9000000-0000-0000-0000-00000000000a', 'assistant',
      'x', 'complete', 'ac000000-0000-0000-0000-0000000000ff') $$,
  '23503', null, 'séance inconnue refusée');

select * from finish();
rollback;
