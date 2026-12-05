-- Phase 9 : photo de repas (analyses, validation, stockage privé, retrait du consentement).
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@test.local');

select is((select count(*)::int from public.algorithm_versions where algorithm_id = 'meal_photo.recognition'), 1,
  'version de la reconnaissance enregistrée');
select is((select count(*)::int from public.algorithm_versions where algorithm_id = 'meal_photo.screenshot'), 1,
  'version de la lecture de capture d''écran enregistrée');
select is((select count(*)::int from public.algorithm_versions where algorithm_id = 'food.ai_estimate'), 1,
  'version de l''estimation d''un aliment enregistrée');
select is((select public from storage.buckets where id = 'meal-photos'), false, 'bucket des photos privé');

-- ---------- Écritures du serveur (Edge Function, clé service_role) ----------
insert into public.meal_photo_analyses (id, user_id, local_date, meal_slot, photo_path, items, questions, created_at)
values
  ('f1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', '2026-12-01', 'lunch',
   'aaaaaaaa-0000-0000-0000-00000000000a/f1000000-0000-0000-0000-000000000001.jpg',
   '[{"label": "riz", "grams": 180}]', '{Y a-t-il de la sauce ?}', now()),
  ('f1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-00000000000a', '2026-10-01', 'dinner',
   'aaaaaaaa-0000-0000-0000-00000000000a/f1000000-0000-0000-0000-000000000002.jpg', '[]', '{}',
   now() - interval '40 days'),
  ('f1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-00000000000a', '2026-12-01', 'snack',
   null, '[]', '{}', now());
insert into storage.objects (bucket_id, name) values
  ('meal-photos', 'aaaaaaaa-0000-0000-0000-00000000000a/f1000000-0000-0000-0000-000000000001.jpg'),
  ('meal-photos', 'aaaaaaaa-0000-0000-0000-00000000000a/f1000000-0000-0000-0000-000000000002.jpg');
insert into public.ai_usage (user_id, coach, model, prompt_version, input_tokens, output_tokens, outcome)
values ('aaaaaaaa-0000-0000-0000-00000000000a', 'photo', 'gemini-flash-lite-latest', '1.0.0', 900, 200, 'complete');

-- ---------- En tant que B : rien de A ----------
set local role authenticated;
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000000b", "role": "authenticated"}';
select is_empty($$ select id from public.meal_photo_analyses $$, 'B ne voit pas les analyses de A');
select is_empty($$ select name from storage.objects where bucket_id = 'meal-photos' $$, 'B ne voit pas les photos de A');
select throws_ok($$ select public.confirm_meal_photo('f1000000-0000-0000-0000-000000000001', '[]') $$,
  'P0002', null, 'B ne peut pas valider l''analyse de A');
select throws_ok($$ select public.discard_meal_photo('f1000000-0000-0000-0000-000000000001') $$,
  'P0002', null, 'B ne peut pas écarter l''analyse de A');

-- ---------- En tant que A ----------
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000000a", "role": "authenticated"}';
select is((select count(*)::int from public.meal_photo_analyses), 3, 'A lit ses analyses');
select is((select count(*)::int from storage.objects where bucket_id = 'meal-photos'), 1,
  'A lit sa photo récente, pas celle de plus de 30 jours');

select throws_ok(
  $$ insert into public.meal_photo_analyses (user_id, local_date, meal_slot)
     values ('aaaaaaaa-0000-0000-0000-00000000000a', '2026-12-01', 'lunch') $$,
  '42501', null, 'le client ne crée pas d''analyse (serveur seulement)');
select throws_ok(
  $$ update public.meal_photo_analyses set status = 'validated', decided_at = now()
     where id = 'f1000000-0000-0000-0000-000000000001' $$,
  '42501', null, 'le client ne change pas le statut directement');

-- Garder une photo ancienne la rend de nouveau lisible.
update public.meal_photo_analyses set keep_photo = true where id = 'f1000000-0000-0000-0000-000000000002';
select is((select count(*)::int from storage.objects where bucket_id = 'meal-photos'), 2,
  'une photo gardée reste lisible après 30 jours');

-- Rien au journal avant la validation.
select is((select count(*)::int from public.food_entries), 0, 'aucune saisie avant validation');

select throws_ok($$ select public.confirm_meal_photo('f1000000-0000-0000-0000-000000000001', '[]') $$,
  '22023', null, 'au moins un aliment pour valider');

select is(public.confirm_meal_photo('f1000000-0000-0000-0000-000000000001', jsonb_build_array(
  jsonb_build_object('local_date', '2026-12-01', 'meal_slot', 'lunch', 'meal_label', null,
    'food_item_id', (select id from public.food_items where source_code = 'ciqual' order by external_id limit 1),
    'quantity', 150, 'unit', 'g', 'grams', 150, 'name', 'Riz blanc, cuit', 'source_code', 'ciqual',
    'energy_kcal', 200, 'protein_g', 4, 'carbs_g', 44, 'fat_g', 0.5, 'algorithm_version', 'nutrition.portion@1.0.0'),
  jsonb_build_object('local_date', '2026-12-01', 'meal_slot', 'lunch',
    'food_item_id', (select id from public.food_items where source_code = 'ciqual' order by external_id offset 1 limit 1),
    'quantity', 80, 'unit', 'g', 'grams', 80, 'name', 'Brocoli', 'source_code', 'ciqual'))), 2,
  'validation : deux lignes au journal');
select is((select count(*)::int from public.food_entries
           where photo_analysis_id = 'f1000000-0000-0000-0000-000000000001'
             and source_type = 'ai_estimate' and validation_status = 'validated'), 2,
  'saisies tracées : estimation IA validée, liées à la photo');
select is((select status from public.meal_photo_analyses where id = 'f1000000-0000-0000-0000-000000000001'),
  'validated', 'analyse marquée validée');
select is((select entry_count::int from public.meal_photo_analyses where id = 'f1000000-0000-0000-0000-000000000001'),
  2, 'nombre de lignes retenu');
select throws_ok($$ select public.confirm_meal_photo('f1000000-0000-0000-0000-000000000001', '[{}]') $$,
  '23514', null, 'une analyse ne se valide qu''une fois');

-- Un aliment personnel d'un autre utilisateur est refusé (contrôle du journal).
select throws_ok($$ select public.confirm_meal_photo('f1000000-0000-0000-0000-000000000003', jsonb_build_array(
  jsonb_build_object('local_date', '2026-12-01', 'meal_slot', 'snack', 'food_item_id', gen_random_uuid(),
    'quantity', 30, 'unit', 'g', 'grams', 30, 'name', 'Inconnu'))) $$,
  '23503', null, 'aliment introuvable refusé');

select lives_ok($$ select public.discard_meal_photo('f1000000-0000-0000-0000-000000000003') $$, 'A écarte une analyse');
select is((select status from public.meal_photo_analyses where id = 'f1000000-0000-0000-0000-000000000003'),
  'discarded', 'analyse écartée');

-- ---------- Retrait du consentement « photos » ----------
reset role;
insert into public.user_consents (user_id, consent_type, document_version, granted)
values ('aaaaaaaa-0000-0000-0000-00000000000a', 'photos', '1.0', false);
select is((select count(*)::int from public.meal_photo_analyses where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'), 0,
  'retrait du consentement : analyses effacées');
select is((select count(*)::int from public.food_entries where user_id = 'aaaaaaaa-0000-0000-0000-00000000000a'), 2,
  'les repas validés restent au journal');
select is((select count(*)::int from public.audit_logs where action = 'photos.erased'), 1, 'effacement tracé');

select * from finish();
rollback;
