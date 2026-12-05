-- Synthèses du jour (Accueil) : une conversation par synthèse et par jour, coach cohérent,
-- invisibles aux autres utilisateurs.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@test.local');

select is((select count(*)::int from public.algorithm_versions
           where (algorithm_id, version) in (('coach.auto_daily_brief', '1.0.0'),
                                             ('coach.sport_prompt', '1.5.0'))), 2,
  'versions des synthèses du jour et du prompt sportif enregistrées');

insert into public.coach_conversations (id, user_id, coach, title, origin, brief, brief_date) values
  ('c8000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-00000000000a', 'sport',
   'État de forme du 5 décembre', 'auto_daily', 'form', '2026-12-05');

select throws_ok(
  $$ insert into public.coach_conversations (user_id, coach, title, origin, brief, brief_date) values
     ('aaaaaaaa-0000-0000-0000-00000000000a', 'sport', 'x', 'auto_daily', 'form', '2026-12-05') $$,
  '23505', null, 'une seule synthèse « forme » par jour');

select lives_ok(
  $$ insert into public.coach_conversations (user_id, coach, title, origin, brief, brief_date) values
     ('aaaaaaaa-0000-0000-0000-00000000000a', 'sport', 'x', 'auto_daily', 'form', '2026-12-06') $$,
  'le lendemain : nouvelle synthèse');

select throws_ok(
  $$ insert into public.coach_conversations (user_id, coach, title, origin, brief, brief_date) values
     ('aaaaaaaa-0000-0000-0000-00000000000a', 'sport', 'x', 'auto_daily', 'nutrition', '2026-12-05') $$,
  '23514', null, 'le bilan alimentation revient au coach alimentaire');

select throws_ok(
  $$ insert into public.coach_conversations (user_id, coach, title, origin) values
     ('aaaaaaaa-0000-0000-0000-00000000000a', 'sport', 'x', 'auto_daily') $$,
  '23514', null, 'synthèse sans type ni date refusée');

select throws_ok(
  $$ insert into public.coach_conversations (user_id, coach, title, brief, brief_date) values
     ('aaaaaaaa-0000-0000-0000-00000000000a', 'sport', 'x', 'form', '2026-12-05') $$,
  '23514', null, 'conversation ordinaire sans type de synthèse');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select is_empty($$ select id from public.coach_conversations where origin = 'auto_daily' $$,
  'B ne voit pas les synthèses de A');
reset role;

select * from finish();
rollback;
