-- Documents importés pour le coach : isolation, droits, effacement avec la conversation et au
-- retrait du consentement.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-000000000001', 'doc-a@example.test'),
  ('d0000000-0000-4000-8000-000000000002', 'doc-b@example.test');
insert into public.coach_conversations (id, user_id, coach, title) values
  ('d1000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'sport', 'Séance');
insert into public.coach_documents (id, user_id, coach, conversation_id, name, mime, size_bytes, kind, content) values
  ('d2000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'sport',
   'd1000000-0000-4000-8000-000000000001', 'seance.pdf', 'application/pdf', 1200, 'training_report', '10 x 400 m'),
  ('d2000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001', 'nutrition',
   null, 'plan.txt', 'text/plain', 300, 'meal_plan', 'Petit déjeuner'),
  ('d2000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000002', 'nutrition',
   null, 'autre.txt', 'text/plain', 10, 'other', 'B');

set local role authenticated;
set local request.jwt.claims = '{"sub": "d0000000-0000-4000-8000-000000000001"}';
select is((select count(*)::int from public.coach_documents), 2, 'le propriétaire voit ses documents seulement');
select throws_ok($$ insert into public.coach_documents (user_id, coach, name, mime, size_bytes, content)
                   values ('d0000000-0000-4000-8000-000000000001', 'sport', 'x.txt', 'text/plain', 1, 'x') $$,
  '42501', null, 'l''app ne crée pas de document (le serveur le fait)');
select throws_ok($$ update public.coach_documents set content = 'modifié' $$,
  '42501', null, 'l''app ne modifie pas le texte d''un document');
delete from public.coach_documents where id = 'd2000000-0000-4000-8000-000000000003';
reset role;
select is((select count(*)::int from public.coach_documents where id = 'd2000000-0000-4000-8000-000000000003'), 1,
  'impossible de supprimer le document d''un autre');

set local role authenticated;
set local request.jwt.claims = '{"sub": "d0000000-0000-4000-8000-000000000001"}';
delete from public.coach_documents where id = 'd2000000-0000-4000-8000-000000000002';
reset role;
select is((select count(*)::int from public.coach_documents where id = 'd2000000-0000-4000-8000-000000000002'), 0,
  'le propriétaire supprime son document');

select throws_ok($$ insert into public.coach_documents (user_id, coach, name, mime, size_bytes, content)
                   values ('d0000000-0000-4000-8000-000000000001', 'sport', 'x.exe', 'application/x-msdownload', 1, 'x') $$,
  '23514', null, 'type de fichier refusé');
select ok(has_table_privilege('service_role', 'public.coach_documents', 'INSERT, UPDATE'),
  'le serveur écrit les documents');

delete from public.coach_conversations where id = 'd1000000-0000-4000-8000-000000000001';
select is((select count(*)::int from public.coach_documents where id = 'd2000000-0000-4000-8000-000000000001'), 0,
  'effacé avec sa conversation');

insert into public.coach_documents (user_id, coach, name, mime, size_bytes, content)
values ('d0000000-0000-4000-8000-000000000002', 'sport', 'y.txt', 'text/plain', 1, 'y');
insert into public.user_consents (user_id, consent_type, document_version, granted)
values ('d0000000-0000-4000-8000-000000000002', 'ai_coach', 'v1', false);
select is((select count(*)::int from public.coach_documents where user_id = 'd0000000-0000-4000-8000-000000000002'), 0,
  'retrait du consentement : documents effacés');

select is((select count(*)::int from public.coach_messages where cardinality(document_ids) > 0), 0,
  'messages : liste des documents joints, vide par défaut');

select * from finish();
rollback;
