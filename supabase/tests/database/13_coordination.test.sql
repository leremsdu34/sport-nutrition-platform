-- Phase 8 : moteur de coordination (alertes sport ↔ nutrition) et journal des décisions.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@test.local');

select is((select count(*)::int from public.algorithm_versions
           where (algorithm_id, version) in (('coordination.cross_check', '1.0.0'),
                                             ('coach.training_validation', '1.1.0'),
                                             ('coordination.goal_coherence', '1.0.0'))), 3,
  'versions du contrôle croisé déclarées');

-- ---------- Données de A (écrites comme le ferait l'app) et alertes (Edge Function) ----------
insert into public.nutrition_day_types (id, user_id, name, category, carb_level) values
  ('d3000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'Repos bas', 'rest', 'low'),
  ('d3000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-00000000000a', 'Course', 'running', 'high'),
  ('d3000000-0000-0000-0000-000000000003', 'bbbbbbbb-0000-0000-0000-00000000000b', 'Type de B', 'running', 'high');
insert into public.nutrition_plan_days (id, user_id, local_date, day_type_id) values
  ('e3000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', current_date + 2,
   'd3000000-0000-0000-0000-000000000001'),
  ('e3000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-00000000000a', current_date + 3,
   'd3000000-0000-0000-0000-000000000001');

insert into public.coordination_alerts (id, user_id, local_date, rule, severity, owner, title, reasons, suggestion, algorithms, inputs_hash)
select v.id::uuid, 'aaaaaaaa-0000-0000-0000-00000000000a', v.d, v.rule, 'warning', v.owner, v.title,
       array['Séance intense prévue.'], v.s, array['coordination.cross_check@1.0.0'], v.h
from (values
  ('a3000000-0000-0000-0000-000000000001', current_date + 2, 'hard_session_low_carb', 'nutrition', 'Séance intense un jour bas',
   jsonb_build_object('kind', 'set_day_type', 'day_type_id', 'd3000000-0000-0000-0000-000000000002', 'day_type_name', 'Course',
                      'plan_day_id', 'e3000000-0000-0000-0000-000000000001', 'plan_updated_at', (now() + interval '1 minute')::text), 'h1'),
  -- Plan modifié depuis l'alerte : rien n'est écrasé.
  ('a3000000-0000-0000-0000-000000000002', current_date + 3, 'hard_session_low_carb', 'nutrition', 'Plan modifié depuis',
   jsonb_build_object('kind', 'set_day_type', 'day_type_id', 'd3000000-0000-0000-0000-000000000002', 'day_type_name', 'Course',
                      'plan_day_id', 'e3000000-0000-0000-0000-000000000002', 'plan_updated_at', '2000-01-01T00:00:00Z'), 'h2'),
  ('a3000000-0000-0000-0000-000000000003', current_date, 'hard_session_while_ease', 'sport', 'État à ménager',
   jsonb_build_object('kind', 'ask_coach', 'coach', 'sport', 'prompt', 'Adapte ma séance.'), 'h3'),
  -- Type de journée d'un autre utilisateur : jamais appliqué.
  ('a3000000-0000-0000-0000-000000000004', current_date + 2, 'rest_type_on_session_day', 'nutrition', 'Type étranger',
   jsonb_build_object('kind', 'set_day_type', 'day_type_id', 'd3000000-0000-0000-0000-000000000003', 'day_type_name', 'Type de B',
                      'plan_day_id', 'e3000000-0000-0000-0000-000000000001'), 'h4')
) as v(id, d, rule, owner, title, s, h);

select throws_ok(
  $$ insert into public.coordination_alerts (user_id, local_date, rule, severity, owner, title, inputs_hash)
     values ('aaaaaaaa-0000-0000-0000-00000000000a', current_date + 2, 'hard_session_low_carb', 'warning', 'nutrition', 'Doublon', 'h1') $$,
  '23505', null, 'une même contradiction (date, règle, empreinte) n''est journalisée qu''une fois');

-- ---------- En tant que B ----------
set local role authenticated;
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000000b", "role": "authenticated"}';
select is((select count(*)::int from public.coordination_alerts), 0, 'B ne voit pas les alertes de A');
select throws_ok($$ select public.decide_coordination_alert('a3000000-0000-0000-0000-000000000001', 'accept') $$,
  'P0002', null, 'B ne peut pas décider pour A');

-- ---------- En tant que A ----------
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000000a", "role": "authenticated"}';
select is((select count(*)::int from public.coordination_alerts where status = 'open'), 4, 'A voit ses alertes');
select throws_ok(
  $$ insert into public.coordination_alerts (user_id, local_date, rule, severity, owner, title, inputs_hash)
     values ('aaaaaaaa-0000-0000-0000-00000000000a', current_date, 'hard_session_low_carb', 'warning', 'nutrition', 'Faux', 'x') $$,
  '42501', null, 'le client ne peut pas fabriquer une alerte');
select throws_ok(
  $$ update public.coordination_alerts set status = 'accepted', decided_at = now() $$,
  '42501', null, 'le client ne peut pas changer le statut sans la RPC');

select is((public.decide_coordination_alert('a3000000-0000-0000-0000-000000000001', 'accept')) ->> 'status', 'accepted',
  'A accepte le changement de type de journée');
select is((select day_type_id from public.nutrition_plan_days where id = 'e3000000-0000-0000-0000-000000000001'),
  'd3000000-0000-0000-0000-000000000002'::uuid, 'le type de la journée est appliqué');
select is((select applied_ref ->> 'previous_day_type_id' from public.coordination_alerts where id = 'a3000000-0000-0000-0000-000000000001'),
  'd3000000-0000-0000-0000-000000000001', 'le journal garde le type précédent');

select throws_ok($$ select public.decide_coordination_alert('a3000000-0000-0000-0000-000000000002', 'accept') $$,
  '40001', null, 'un plan modifié depuis l''alerte n''est pas écrasé');
select throws_ok($$ select public.decide_coordination_alert('a3000000-0000-0000-0000-000000000004', 'accept') $$,
  '23503', null, 'un type de journée d''un autre utilisateur n''est jamais appliqué');

select is((public.decide_coordination_alert('a3000000-0000-0000-0000-000000000003', 'dismiss')) ->> 'applied', null,
  'ignorer une alerte n''applique rien');
select throws_ok($$ select public.decide_coordination_alert('a3000000-0000-0000-0000-000000000003', 'accept') $$,
  '55000', null, 'une alerte traitée ne se décide pas deux fois');

reset role;
select is((select count(*)::int from public.domain_events where event_type = 'coordination.alert_decided'), 2,
  'chaque décision émet un événement');

select * from finish();
rollback;
