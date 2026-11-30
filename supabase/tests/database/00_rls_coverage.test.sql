-- Garde-fous globaux : s'appliquent automatiquement à toute future table.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

select is_empty(
  $$ select c.relname::text from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity $$,
  'RLS est activée sur toutes les tables du schéma public'
);

select is_empty(
  $$ select table_name::text from information_schema.role_table_grants
     where table_schema = 'public' and grantee = 'anon' $$,
  'le rôle anon n''a aucun droit sur les tables du schéma public'
);

-- Toute table portant user_id a une politique, sauf les tables système listées.
select is_empty(
  $$ select c.relname::text from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     join pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id'
     where n.nspname = 'public' and c.relkind = 'r'
       and c.relname not in ('domain_events', 'audit_logs', 'integration_tokens', 'ai_usage', 'sync_jobs')
       and not exists (select 1 from pg_policy p where p.polrelid = c.oid) $$,
  'chaque table utilisateur a au moins une politique RLS'
);

select is_empty(
  $$ select c.relname::text from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relname in ('domain_events', 'audit_logs', 'integration_tokens', 'ai_usage', 'sync_jobs')
       and (exists (select 1 from pg_policy p where p.polrelid = c.oid)
            or has_table_privilege('authenticated', c.oid, 'SELECT')) $$,
  'les tables système n''ont ni politique ni droit client'
);

select * from finish();
rollback;
