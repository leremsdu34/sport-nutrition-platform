-- Bilan du jour unique (coach unique) et usage du coach visible par l'utilisateur.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@test.local');

select lives_ok(
  $$ insert into public.coach_conversations (id, user_id, coach, title, origin, brief, brief_date) values
     ('c9000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-00000000000a', 'global',
      'Bilan du jour du 11 décembre', 'auto_daily', 'day', '2026-12-11') $$,
  'bilan du jour du coach unique');

select throws_ok(
  $$ insert into public.coach_conversations (user_id, coach, title, origin, brief, brief_date) values
     ('aaaaaaaa-0000-0000-0000-00000000000a', 'global', 'x', 'auto_daily', 'day', '2026-12-11') $$,
  '23505', null, 'un seul bilan par jour');

select throws_ok(
  $$ insert into public.coach_conversations (user_id, coach, title, origin, brief, brief_date) values
     ('aaaaaaaa-0000-0000-0000-00000000000a', 'sport', 'x', 'auto_daily', 'day', '2026-12-12') $$,
  '23514', null, 'le bilan du jour revient au coach unique');

select throws_ok(
  $$ insert into public.coach_conversations (user_id, coach, title, origin, brief, brief_date) values
     ('aaaaaaaa-0000-0000-0000-00000000000a', 'global', 'x', 'auto_daily', 'form', '2026-12-12') $$,
  '23514', null, 'le coach unique ne fait que le bilan du jour');

insert into public.coach_messages (user_id, conversation_id, role, content, status) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'c9000000-0000-0000-0000-00000000000a', 'user', 'Bilan', 'complete');
insert into public.ai_usage (user_id, conversation_id, coach, model, prompt_version, input_tokens, output_tokens, outcome) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'c9000000-0000-0000-0000-00000000000a', 'global', 'm', 'v', 1000, 200, 'complete'),
  ('aaaaaaaa-0000-0000-0000-00000000000a', null, 'global', 'm', 'v', 500, 50, 'complete');
-- Mois précédent : hors du total.
insert into public.ai_usage (user_id, coach, model, prompt_version, input_tokens, output_tokens, outcome, created_at) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'global', 'm', 'v', 9999, 9999, 'complete', now() - interval '40 days');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select month_tokens, today_messages from public.coach_usage() $$,
  $$ values (1750::bigint, 1::bigint) $$, 'usage de A : jetons du mois et messages du jour');
select throws_ok($$ select count(*) from public.ai_usage $$, '42501', null,
  'ai_usage reste illisible côté client');
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select results_eq($$ select month_tokens, today_messages from public.coach_usage() $$,
  $$ values (0::bigint, 0::bigint) $$, 'B ne voit que son propre usage');
reset role;

select * from finish();
rollback;
