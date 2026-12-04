-- Phase 6 : référentiel alimentaire, journal, recettes, types de journée, modèles et plan.
begin;
create extension if not exists pgtap with schema extensions;
select plan(46);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'b@test.local');

select ok((select count(*) > 3000 from public.food_items where source_code = 'ciqual' and owner_user_id is null),
  'référentiel CIQUAL chargé');
select is((select count(*)::int from public.algorithm_versions where algorithm_id like 'nutrition.%'), 10,
  'versions des algorithmes nutritionnels enregistrées');
select is(public.fold_search('Pâtes ÉPAISSES d’été'), 'pates epaisses d ete', 'pliage des accents et de la casse');

-- ---------- En tant que A ----------
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-00000000000a", "role": "authenticated"}';

select ok((select count(*) > 0 from public.search_foods('riz blanc cuit')), 'recherche dans le référentiel');
select ok((select bool_and(search_text like '%pate%') from public.search_foods('PÂTES', 5)),
  'recherche insensible aux accents et à la casse');
select ok((select bool_or(search_text like 'poulet%roti%') from public.search_foods('roti poulet', 10)),
  'recherche par mots-clés, dans n''importe quel ordre');
select ok((select count(*) > 0 from public.search_foods('pates completes', 10) where search_text like '%complet%'),
  'recherche au pluriel et au féminin');
select ok((select count(*) > 0 from public.search_foods('bananne', 10)), 'recherche tolérante aux fautes de frappe');
select is((select count(*)::int from public.food_sources), 3, 'fournisseurs lisibles avec leur licence');

-- Référentiel en lecture seule
select is_empty(
  $$ update public.food_items set energy_kcal = 1 where source_code = 'ciqual' returning id $$,
  'le référentiel CIQUAL n''est pas modifiable');
select is_empty(
  $$ delete from public.food_items where source_code = 'ciqual' returning id $$,
  'le référentiel CIQUAL n''est pas supprimable');
select throws_ok(
  $$ insert into public.food_items (source_code, external_id, name) values ('ciqual', '99999', 'Faux') $$,
  '42501', null, 'impossible d''ajouter au référentiel');

-- Aliments personnels
select lives_ok(
  $$ insert into public.food_items (id, source_code, name, brand, energy_kcal, protein_g, carbs_g, fat_g)
     values ('f0000000-0000-0000-0000-00000000000a', 'user', 'Granola maison', null, 450, 10, 60, 18) $$,
  'A crée un aliment personnel');
select results_eq(
  $$ select data_quality::text, owner_user_id::text from public.food_items where id = 'f0000000-0000-0000-0000-00000000000a' $$,
  $$ values ('declared', 'aaaaaaaa-0000-0000-0000-00000000000a') $$,
  'aliment personnel : déclaré, rattaché à A');
select lives_ok(
  $$ insert into public.food_items (id, source_code, barcode, name, protein_g)
     values ('f0000000-0000-0000-0000-0000000000b1', 'off', '3017620422003', 'Produit scanné', 6.3) $$,
  'A enregistre un produit scanné vérifié');
select ok((select imported_at is not null from public.food_items where id = 'f0000000-0000-0000-0000-0000000000b1'),
  'date d''import Open Food Facts renseignée');
select throws_ok(
  $$ insert into public.food_items (source_code, name) values ('off', 'Sans code') $$,
  '23514', null, 'un produit Open Food Facts a un code-barres');
select throws_ok(
  $$ insert into public.food_items (source_code, barcode, name) values ('off', '3017620422003', 'Doublon') $$,
  '23505', null, 'un code-barres par utilisateur');
select throws_ok(
  $$ insert into public.food_items (source_code, name, protein_g) values ('user', 'Impossible', 120) $$,
  '23514', null, 'valeurs pour 100 g bornées');
select lives_ok(
  $$ insert into public.food_portions (food_item_id, label, grams)
     select id, '1 bol', 250 from public.food_items where source_code = 'ciqual' limit 1 $$,
  'A ajoute sa portion à un aliment du référentiel');

-- Recette
select lives_ok(
  $$ insert into public.recipes (id, name, servings, cooked_weight_g)
     values ('c0000000-0000-0000-0000-00000000000a', 'Bol riz poulet', 2, 450) $$,
  'A crée une recette');
select lives_ok(
  $$ insert into public.recipe_ingredients (recipe_id, food_item_id, quantity, unit, grams, position)
     select 'c0000000-0000-0000-0000-00000000000a', id, 300, 'g', 300, 1
     from public.food_items where source_code = 'ciqual' and external_id = '9104' $$,
  'ingrédient du référentiel');
select lives_ok(
  $$ insert into public.recipe_ingredients (recipe_id, food_item_id, quantity, unit, grams, position)
     values ('c0000000-0000-0000-0000-00000000000a', 'f0000000-0000-0000-0000-00000000000a', 40, 'g', 40, 2) $$,
  'ingrédient personnel');
select lives_ok($$ select public.duplicate_recipe('c0000000-0000-0000-0000-00000000000a', 'Bol copié') $$,
  'A duplique une recette');
select is((select count(*)::int from public.recipe_ingredients i join public.recipes r on r.id = i.recipe_id
           where r.name = 'Bol copié'), 2,
  'dupliquer une recette copie ses ingrédients');
select throws_ok(
  $$ delete from public.food_items where id = 'f0000000-0000-0000-0000-00000000000a' $$,
  '23503', null, 'un aliment utilisé dans une recette ne disparaît pas en silence');

-- Journal
select lives_ok(
  $$ insert into public.food_entries (local_date, meal_slot, food_item_id, quantity, unit, grams, name,
       source_code, energy_kcal, protein_g, carbs_g, fat_g)
     values ('2026-12-01', 'breakfast', 'f0000000-0000-0000-0000-00000000000a', 60, 'g', 60,
       'Granola maison', 'user', 270, 6, 36, 10.8) $$,
  'A note son petit-déjeuner');
select throws_ok(
  $$ insert into public.food_entries (local_date, meal_slot, quantity, unit, grams, name)
     values ('2026-12-01', 'lunch', 100, 'g', 100, 'Rien') $$,
  '23514', null, 'une saisie porte un aliment ou une recette');
select throws_ok(
  $$ insert into public.food_entries (local_date, meal_slot, meal_label, recipe_id, quantity, unit, grams, name)
     values ('2026-12-01', 'lunch', 'Libellé', 'c0000000-0000-0000-0000-00000000000a', 1, 'serving', 225, 'Bol') $$,
  '23514', null, 'un libellé seulement pour une prise personnalisée');
select throws_ok(
  $$ insert into public.food_entries (local_date, meal_slot, food_item_id, quantity, unit, grams, name, source_type)
     values ('2026-12-01', 'lunch', 'f0000000-0000-0000-0000-00000000000a', 1, 'g', 1, 'x', 'ai_estimate') $$,
  '42501', null, 'la source d''une saisie est réservée au serveur');

-- Types de journée et historique des objectifs
select lives_ok(
  $$ insert into public.nutrition_day_types (id, name, category, carb_level, energy_kcal, protein_g, carbs_g, fat_g, is_default)
     values ('d0000000-0000-0000-0000-00000000000a', 'Journée habituelle', 'custom', 'moderate', 2400, 140, 300, 70, true),
            ('d0000000-0000-0000-0000-0000000000b2', 'Sortie longue', 'running', 'high', 2900, 140, 420, 70, false) $$,
  'A crée ses types de journée');
select throws_ok(
  $$ insert into public.nutrition_day_types (name, is_default) values ('Autre défaut', true) $$,
  '23505', null, 'un seul type par défaut');
select lives_ok(
  $$ update public.nutrition_day_types set energy_kcal = 2500, origin = 'engine',
       algorithm_version = 'nutrition.targets@1.0.0', rationale = 'Validé'
     where id = 'd0000000-0000-0000-0000-00000000000a' $$,
  'A valide une proposition du moteur');
select is((select count(*)::int from public.nutrition_target_history), 3, 'chaque changement d''objectif est historisé');
select throws_ok(
  $$ delete from public.nutrition_target_history $$,
  '42501', null, 'historique en lecture seule');

-- Modèles et plan
select lives_ok(
  $$ insert into public.nutrition_templates (id, kind, name, category, day_type_id)
     values ('e0000000-0000-0000-0000-00000000000a', 'day', 'Veille de sortie longue', 'running',
             'd0000000-0000-0000-0000-0000000000b2');
     insert into public.nutrition_template_items (template_id, meal_slot, recipe_id, quantity, unit, grams)
     values ('e0000000-0000-0000-0000-00000000000a', 'dinner', 'c0000000-0000-0000-0000-00000000000a', 1, 'serving', 225);
     insert into public.nutrition_template_items (template_id, meal_slot, food_item_id, quantity, unit, grams)
     values ('e0000000-0000-0000-0000-00000000000a', 'breakfast', 'f0000000-0000-0000-0000-00000000000a', 60, 'g', 60) $$,
  'A crée une journée type');
select is(public.apply_nutrition_template('e0000000-0000-0000-0000-00000000000a',
            array['2026-12-05', '2026-12-06', '2026-12-05']::date[]), 2,
  'affecter la journée type à deux dates');
select results_eq(
  $$ select count(distinct d.id)::int, count(i.id)::int, min(d.day_type_id::text)
     from public.nutrition_plan_days d join public.nutrition_plan_items i on i.plan_day_id = d.id $$,
  $$ values (2, 4, 'd0000000-0000-0000-0000-0000000000b2') $$,
  'repas copiés dans le plan avec le type de journée');
select is(public.apply_nutrition_template('e0000000-0000-0000-0000-00000000000a', array['2026-12-05']::date[]), 1,
  'réaffecter remplace les repas prévus');
select is((select count(*)::int from public.nutrition_plan_items), 4, 'pas de doublon après réaffectation');
select lives_ok($$ select public.duplicate_template('e0000000-0000-0000-0000-00000000000a', 'Copie') $$,
  'A duplique une journée type');
select is((select count(*)::int from public.nutrition_template_items i join public.nutrition_templates t on t.id = i.template_id
           where t.name = 'Copie'), 2,
  'dupliquer une journée type copie ses repas');

-- ---------- En tant que B ----------
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-0000-0000-00000000000b", "role": "authenticated"}';
select is((select count(*)::int from public.food_items where owner_user_id is not null), 0,
  'B ne voit pas les aliments de A');
select is((select count(*)::int from public.food_entries) + (select count(*)::int from public.recipes)
          + (select count(*)::int from public.nutrition_day_types) + (select count(*)::int from public.nutrition_plan_days)
          + (select count(*)::int from public.nutrition_target_history) + (select count(*)::int from public.food_portions where owner_user_id is not null),
  0, 'B ne voit ni le journal, ni les recettes, ni les objectifs, ni le plan de A');
select throws_ok(
  $$ insert into public.food_entries (local_date, meal_slot, food_item_id, quantity, unit, grams, name)
     values ('2026-12-01', 'lunch', 'f0000000-0000-0000-0000-00000000000a', 50, 'g', 50, 'Vol') $$,
  '23503', null, 'B ne peut pas saisir un aliment personnel de A');
select throws_ok(
  $$ select public.apply_nutrition_template('e0000000-0000-0000-0000-00000000000a', array['2026-12-07']::date[]) $$,
  'P0002', null, 'B ne peut pas appliquer un modèle de A');

select * from finish();
rollback;
