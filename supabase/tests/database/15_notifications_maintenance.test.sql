-- Module notifications : réglages des rappels et tâche quotidienne (pg_cron).
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, email) values
  ('f1000000-0000-4000-8000-00000000000a', 'a@test.local');

-- ---------- Réglages des rappels ----------
select results_eq(
  $$ select notify_checkin, reminder_morning::text, reminder_evening::text from public.user_preferences
     where user_id = 'f1000000-0000-4000-8000-00000000000a' $$,
  $$ values (true, '08:00:00', '20:30:00') $$,
  'rappels actifs par défaut : 8 h et 20 h 30');

set local role authenticated;
set local request.jwt.claims = '{"sub": "f1000000-0000-4000-8000-00000000000a", "role": "authenticated"}';
select lives_ok(
  $$ update public.user_preferences set notify_checkin = false, reminder_morning = '07:15', reminder_evening = '21:00' $$,
  'A règle ses rappels');
select throws_ok($$ update public.user_preferences set reminder_morning = '04:00' $$, '23514', null,
  'pas de rappel du matin avant 5 h');
select throws_ok($$ update public.user_preferences set reminder_evening = '23:30' $$, '23514', null,
  'pas de rappel du soir après 23 h');
select throws_ok($$ select public.run_daily_maintenance() $$, '42501', null,
  'la tâche quotidienne n''est pas appelable depuis l''app');
select throws_ok($$ select public.verify_maintenance_token('x') $$, '42501', null,
  'la vérification du jeton n''est pas appelable depuis l''app');
reset role;

-- ---------- Tâche quotidienne ----------
insert into public.coordination_alerts (id, user_id, local_date, rule, severity, owner, title, inputs_hash) values
  ('f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-00000000000a', current_date - 3,
   'hard_session_low_carb', 'warning', 'nutrition', 'Ancienne alerte', 'm1'),
  ('f2000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-00000000000a', current_date,
   'hard_session_low_carb', 'warning', 'nutrition', 'Alerte du jour', 'm2'),
  ('f2000000-0000-4000-8000-000000000003', 'f1000000-0000-4000-8000-00000000000a', current_date - 1,
   'hard_session_low_carb', 'warning', 'nutrition', 'Hier (fuseau en avance)', 'm3');
insert into public.coach_conversations (id, user_id, coach) values
  ('f3000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-00000000000a', 'sport');
insert into public.coach_documents (id, user_id, coach, conversation_id, name, mime, size_bytes, content, created_at) values
  ('f4000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-00000000000a', 'sport', null,
   'vieux.txt', 'text/plain', 10, 'texte', now() - interval '2 days'),
  ('f4000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-00000000000a', 'sport', null,
   'recent.txt', 'text/plain', 10, 'texte', now() - interval '1 hour'),
  ('f4000000-0000-4000-8000-000000000003', 'f1000000-0000-4000-8000-00000000000a', 'sport',
   'f3000000-0000-4000-8000-000000000001', 'envoye.txt', 'text/plain', 10, 'texte', now() - interval '2 days');

select lives_ok($$ select public.run_daily_maintenance() $$, 'la tâche quotidienne tourne');
select is((select status from public.coordination_alerts where id = 'f2000000-0000-4000-8000-000000000001'),
  'expired', 'alerte dont la date est passée : expirée');
select is((select decided_at is not null from public.coordination_alerts where id = 'f2000000-0000-4000-8000-000000000001'),
  true, 'expiration datée');
select is((select status from public.coordination_alerts where id = 'f2000000-0000-4000-8000-000000000002'),
  'open', 'alerte du jour : inchangée');
select is((select status from public.coordination_alerts where id = 'f2000000-0000-4000-8000-000000000003'),
  'open', 'alerte d''hier : gardée un jour de plus (fuseaux)');
select is((select array_agg(name order by name) from public.coach_documents
           where user_id = 'f1000000-0000-4000-8000-00000000000a'),
  array['envoye.txt', 'recent.txt'], 'document jamais envoyé de plus de 24 h : effacé');
select ok((select public.run_daily_maintenance() ->> 'photo_purge') in ('skipped', 'not_configured'),
  'sans URL du projet dans le Vault, pas d''appel HTTP');

-- ---------- Jeton de l'appel planifié ----------
select is((select count(*)::int from vault.decrypted_secrets where name = 'tandem_maintenance_token'), 1,
  'jeton créé dans le Vault par la migration');
select is(public.verify_maintenance_token(
            (select decrypted_secret from vault.decrypted_secrets where name = 'tandem_maintenance_token')),
  true, 'le bon jeton est accepté');
select is(public.verify_maintenance_token(repeat('0', 64)), false, 'un autre jeton est refusé');

select * from finish();
rollback;
