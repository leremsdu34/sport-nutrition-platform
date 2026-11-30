-- Comportement des tables système (exécuté en propriétaire, comme le service).
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email) values ('33333333-3333-3333-3333-333333333333', 'c@test.local');
insert into public.audit_logs (user_id, actor, action) values ('33333333-3333-3333-3333-333333333333', 'system', 'privacy.export');

select throws_ok($$ update public.audit_logs set action = 'x' $$, '42501', null, 'audit_logs est append-only (update)');
select throws_ok($$ delete from public.audit_logs $$, '42501', null, 'audit_logs est append-only (delete)');

-- Suppression du compte : données effacées en cascade, journal d'audit anonymisé conservé.
delete from auth.users where id = '33333333-3333-3333-3333-333333333333';
select is((select count(*)::int from public.user_profiles where user_id = '33333333-3333-3333-3333-333333333333'), 0, 'profil supprimé en cascade');
select is((select count(*)::int from public.audit_logs where action = 'privacy.export' and user_id is null), 1, 'audit conservé et anonymisé');

set local role anon;
select throws_ok($$ select * from public.user_profiles $$, '42501', null, 'anon ne lit aucun profil');

select * from finish();
rollback;
