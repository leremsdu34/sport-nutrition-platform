-- Phase 7 : coach alimentaire IA (conversations, propositions, décisions, mémoire, usage).
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@test.local');

select is((select count(distinct algorithm_id)::int from public.algorithm_versions where algorithm_id in ('coach.nutrition_prompt', 'coach.proposal_validation', 'coach.number_check')), 3,
  'versions du prompt et des contrôles enregistrées');

-- ---------- Écritures du serveur (Edge Function, clé service_role) ----------
insert into public.coach_conversations (id, user_id, title) values
  ('c1000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-00000000000a', 'Demain : musculation');
insert into public.coach_messages (id, user_id, conversation_id, role, content, tools_used) values
  ('a1000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-00000000000a',
   'c1000000-0000-0000-0000-00000000000a', 'assistant', 'Voici un déjeuner.', '{get_food_diary}');
insert into public.nutrition_day_types (id, user_id, name, category, energy_kcal, protein_g, carbs_g, fat_g, is_default)
values ('d1000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-00000000000a', 'Musculation',
        'strength', 2400, 140, 280, 80, true);
insert into public.coach_proposals (id, user_id, conversation_id, message_id, kind, validation_level, title, payload)
select v.id::uuid, 'aaaaaaaa-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-00000000000a',
       'a1000000-0000-0000-0000-00000000000a', v.kind, v.level, v.title, v.payload
from (values
  ('e1000000-0000-0000-0000-000000000001', 'meal', 'confirm', 'Déjeuner protéiné',
   jsonb_build_object('date', '2026-12-02', 'meal_slot', 'lunch', 'items', jsonb_build_array(
     jsonb_build_object('food_item_id', (select id from public.food_items where source_code = 'ciqual' order by external_id limit 1), 'grams', 150),
     jsonb_build_object('food_item_id', (select id from public.food_items where source_code = 'ciqual' order by external_id offset 1 limit 1), 'grams', 80)))),
  ('e1000000-0000-0000-0000-000000000002', 'meal', 'confirm', 'Collation', jsonb_build_object('date', '2026-12-02',
   'meal_slot', 'snack', 'items', '[]'::jsonb)),
  ('e1000000-0000-0000-0000-000000000003', 'target_change', 'confirm_explicit', 'Plus de fibres',
   jsonb_build_object('day_type_id', 'd1000000-0000-0000-0000-00000000000a', 'targets', jsonb_build_object('fiber_g', 35),
                      'base_updated_at', (now() + interval '1 minute')::text, 'algorithm_version', 'coach.proposal_validation@1.0.0')),
  ('e1000000-0000-0000-0000-000000000004', 'target_change', 'confirm_explicit', 'Objectif ancien',
   jsonb_build_object('day_type_id', 'd1000000-0000-0000-0000-00000000000a', 'targets', jsonb_build_object('protein_g', 150),
                      'base_updated_at', '2000-01-01T00:00:00Z')),
  ('e1000000-0000-0000-0000-000000000005', 'memory', 'confirm', 'Mémoire',
   jsonb_build_object('category', 'preferences', 'content', 'Préfère les déjeuners rapides (moins de 15 min).')),
  ('e1000000-0000-0000-0000-000000000006', 'day_template', 'confirm', 'Journée musculation',
   jsonb_build_object('name', 'Journée musculation (coach)', 'category', 'strength', 'meals', jsonb_build_array(
     jsonb_build_object('meal_slot', 'breakfast', 'items', jsonb_build_array(
       jsonb_build_object('food_item_id', (select id from public.food_items where source_code = 'ciqual' order by external_id limit 1), 'grams', 60))),
     jsonb_build_object('meal_slot', 'dinner', 'items', jsonb_build_array(
       jsonb_build_object('food_item_id', (select id from public.food_items where source_code = 'ciqual' order by external_id offset 2 limit 1), 'grams', 200))))))
) as v(id, kind, level, title, payload);
insert into public.ai_usage (user_id, conversation_id, coach, model, prompt_version, input_tokens, output_tokens, outcome)
values ('aaaaaaaa-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-00000000000a', 'nutrition',
        'claude-opus-5-5', '1.0.0', 1200, 300, 'complete');

-- ---------- En tant que B : rien de A n'est visible ----------
set local role authenticated;
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000000b", "role": "authenticated"}';
select is_empty($$ select id from public.coach_conversations $$, 'B ne voit pas les conversations de A');
select is_empty($$ select id from public.coach_messages $$, 'B ne voit pas les messages de A');
select is_empty($$ select id from public.coach_proposals $$, 'B ne voit pas les propositions de A');
select throws_ok($$ select public.decide_coach_proposal('e1000000-0000-0000-0000-000000000001', 'accept') $$,
  'P0002', null, 'B ne peut pas décider d''une proposition de A');
select is_empty($$ delete from public.coach_conversations returning id $$, 'B ne peut pas supprimer la conversation de A');

-- ---------- En tant que A ----------
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000000a", "role": "authenticated"}';
select is((select count(*)::int from public.coach_messages), 1, 'A lit ses messages');
select is((select count(*)::int from public.coach_proposals where status = 'pending'), 6, 'A lit ses propositions');

-- Le client n'écrit ni messages, ni propositions, ni usage : seul le serveur le fait.
select throws_ok(
  $$ insert into public.coach_messages (user_id, conversation_id, role, content)
     values ('aaaaaaaa-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-00000000000a', 'assistant', 'Faux') $$,
  '42501', null, 'le client ne peut pas écrire un message du coach');
select throws_ok(
  $$ insert into public.coach_proposals (user_id, conversation_id, kind, validation_level, title, payload)
     values ('aaaaaaaa-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-00000000000a', 'meal', 'confirm', 'Faux', '{}') $$,
  '42501', null, 'le client ne peut pas fabriquer une proposition');
select throws_ok($$ update public.coach_proposals set status = 'accepted' $$,
  '42501', null, 'le client ne peut pas changer le statut sans la RPC');
select throws_ok($$ select * from public.ai_usage $$, '42501', null, 'ai_usage est une table système');

-- Décisions
select is((public.decide_coach_proposal('e1000000-0000-0000-0000-000000000001', 'accept')) ->> 'status', 'accepted',
  'A accepte le déjeuner proposé');
select results_eq(
  $$ select count(*)::int, min(i.meal_slot), sum(i.grams)::int from public.nutrition_plan_items i
     join public.nutrition_plan_days d on d.id = i.plan_day_id where d.local_date = '2026-12-02' $$,
  $$ values (2, 'lunch', 230) $$,
  'le repas accepté devient un repas prévu de la date (le journal n''est pas touché)');
select is_empty($$ select id from public.food_entries $$, 'aucune saisie au journal sans que A la note');
select throws_ok($$ select public.decide_coach_proposal('e1000000-0000-0000-0000-000000000001', 'reject') $$,
  '55000', null, 'une proposition ne se décide qu''une fois');
select is((public.decide_coach_proposal('e1000000-0000-0000-0000-000000000002', 'reject')) ->> 'status', 'rejected',
  'A refuse une proposition');

select throws_ok($$ select public.decide_coach_proposal('e1000000-0000-0000-0000-000000000003', 'accept') $$,
  '42501', null, 'un changement d''objectif demande une confirmation explicite');
select is((public.decide_coach_proposal('e1000000-0000-0000-0000-000000000003', 'accept', true)) ->> 'status', 'accepted',
  'avec la confirmation explicite, l''objectif change');
select results_eq(
  $$ select fiber_g::int, origin, energy_kcal from public.nutrition_day_types where id = 'd1000000-0000-0000-0000-00000000000a' $$,
  $$ values (35, 'coach', 2400) $$,
  'seul le champ proposé change ; origine « coach »');
select ok((select count(*) >= 2 from public.nutrition_target_history where day_type_id = 'd1000000-0000-0000-0000-00000000000a'),
  'le changement est historisé');
select throws_ok($$ select public.decide_coach_proposal('e1000000-0000-0000-0000-000000000004', 'accept', true) $$,
  '40001', null, 'une proposition dépassée par une modification plus récente est refusée');

select lives_ok($$ select public.decide_coach_proposal('e1000000-0000-0000-0000-000000000006', 'accept') $$,
  'A accepte une journée type');
select results_eq(
  $$ select t.kind, count(i.id)::int from public.nutrition_templates t
     join public.nutrition_template_items i on i.template_id = t.id group by t.kind $$,
  $$ values ('day'::text, 2) $$,
  'la journée type et ses lignes sont créées');

-- Mémoire
select lives_ok($$ select public.decide_coach_proposal('e1000000-0000-0000-0000-000000000005', 'accept') $$,
  'A accepte un élément de mémoire');
select results_eq($$ select source, category from public.coach_memory_items $$,
  $$ values ('coach'::text, 'preferences'::text) $$, 'élément de mémoire proposé par le coach');
select lives_ok($$ insert into public.coach_memory_items (category, content) values ('habits', 'Dîne tard le mardi.') $$,
  'A ajoute un élément de mémoire');
select throws_ok($$ insert into public.coach_memory_items (category, content, source) values ('habits', 'X', 'coach') $$,
  '42501', null, 'A ne peut pas attribuer un élément au coach');
select lives_ok($$ update public.coach_memory_items set content = 'Déjeuners en 10 min.' where source = 'coach' $$,
  'A modifie un élément proposé par le coach');

-- Retrait du consentement coach IA : effacement des conversations et de la mémoire.
insert into public.user_consents (consent_type, document_version, granted) values ('ai_coach', '1.0', false);
select is_empty($$ select id from public.coach_conversations $$, 'retrait du consentement : conversations effacées');
select is_empty($$ select id from public.coach_memory_items $$, 'retrait du consentement : mémoire effacée');
select ok((select count(*) = 1 from public.nutrition_templates), 'les données acceptées restent à A');

reset role;
select is((select count(*)::int from public.domain_events where event_type = 'coach.proposal_decided'), 5,
  'chaque décision émet un événement');

select * from finish();
rollback;
