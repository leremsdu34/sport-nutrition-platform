-- Droits explicites de service_role (Edge Functions du coach) : indispensables sur un projet
-- Supabase qui n'expose plus automatiquement les nouvelles tables.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

select ok(has_table_privilege('service_role', 'public.coach_conversations', 'INSERT'),
  'service_role crée les conversations du coach');
select ok(has_table_privilege('service_role', 'public.coach_messages', 'INSERT'),
  'service_role écrit les messages du coach');
select ok(has_table_privilege('service_role', 'public.coach_proposals', 'INSERT, UPDATE'),
  'service_role écrit les propositions du coach');
select ok(has_table_privilege('service_role', 'public.ai_usage', 'SELECT, INSERT'),
  'service_role tient le compteur d''usage IA');
select ok(has_table_privilege('service_role', 'public.audit_logs', 'INSERT'),
  'service_role écrit le journal d''audit');
select ok(has_table_privilege('service_role', 'public.coach_conversations', 'DELETE'),
  'service_role applique la durée de conservation');

-- Les objets futurs héritent des mêmes droits.
create table public.zz_grant_probe (id int);
select ok(has_table_privilege('service_role', 'public.zz_grant_probe', 'INSERT'),
  'nouvelle table : droits de service_role par défaut');
select ok(not has_table_privilege('anon', 'public.zz_grant_probe', 'SELECT'),
  'nouvelle table : rien pour anon sans droit explicite');
select ok(not has_table_privilege('anon', 'public.coach_messages', 'SELECT'),
  'anon ne lit pas les messages du coach');

select * from finish();
rollback;
