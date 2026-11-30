-- =============================================================================
-- Tandem — migration 0005 : nutrition (Phase 6, cahier § 7 et § 8)
--   * référentiel alimentaire multi-fournisseurs avec provenance : CIQUAL (ANSES, données
--     chargées par la migration suivante), Open Food Facts (copie personnelle d'un produit scanné
--     et vérifié), aliments personnels ; portions nommées ; favoris
--   * journal alimentaire : valeurs figées au moment de la saisie (l'historique ne bouge pas si
--     l'aliment change), un repas = une prise (petit-déjeuner, collation… ou libellé libre)
--   * recettes personnelles (ingrédients en grammes, portions, poids cuit facultatif)
--   * types de journée et objectifs (carb cycling LOW / MODERATE / HIGH), historique des objectifs
--   * modèles (journées types et repas favoris), plan nutritionnel daté, hydratation
-- Les totaux, moyennes et comparaisons prévu / réel sont calculés par @tandem/nutrition-engine.
-- Les objectifs ne changent que par une action de l'utilisateur (cahier § 8.4).
-- Mêmes conventions que les migrations 0001 à 0004 : RLS partout, user_id = (select auth.uid()).
-- Un identifiant (uuid) fourni par le client est accepté à la création, comme pour les séances.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Recherche insensible aux accents et à la casse (immutable, utilisable dans un index).
-- Dans public (et non private) : la colonne générée et search_foods l'évaluent pour l'appelant.
-- -----------------------------------------------------------------------------
create function public.fold_search(p text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select lower(translate(coalesce(p, ''),
    'ÀÁÂÃÄÅàáâãäåÇçÈÉÊËèéêëÌÍÎÏìíîïÑñÒÓÔÕÖòóôõöÙÚÛÜùúûüÝýÿŒœÆæ''’',
    'AAAAAAaaaaaaCcEEEEeeeeIIIIiiiiNnOOOOOoooooUUUUuuuuYyyOoAa  '))
$$;
revoke all on function public.fold_search(text) from public, anon;
grant execute on function public.fold_search(text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Fournisseurs de données alimentaires (référentiel, lecture seule)
-- -----------------------------------------------------------------------------
create table public.food_sources (
  code          text primary key check (code in ('ciqual', 'off', 'user')),
  name          text not null,
  publisher     text not null,
  license       text not null,
  license_url   text,
  attribution   text not null,
  version       text,
  reliability   text not null check (reliability in ('reference', 'label', 'user')),
  updated_at    timestamptz not null default now()
);
comment on table public.food_sources is
  'Provenance et licence de chaque base (cahier § 7.4) ; une même donnée n''a pas les mêmes usages selon sa base.';
alter table public.food_sources enable row level security;
revoke all on public.food_sources from anon, authenticated;
grant select on public.food_sources to authenticated;
create policy "food_sources: lecture"
  on public.food_sources for select to authenticated using (true);

insert into public.food_sources (code, name, publisher, license, license_url, attribution, version, reliability) values
  ('ciqual', 'Table Ciqual', 'Anses', 'Licence Ouverte / Etalab 2.0',
   'https://www.etalab.gouv.fr/licence-ouverte-open-licence/',
   'Anses. Table de composition nutritionnelle des aliments Ciqual 2025.', '2025-11-03', 'reference'),
  ('off', 'Open Food Facts', 'Open Food Facts', 'ODbL 1.0',
   'https://opendatacommons.org/licenses/odbl/1-0/',
   'Données Open Food Facts (openfoodfacts.org), licence ODbL.', null, 'label'),
  ('user', 'Saisie personnelle', 'Utilisateur', 'Données personnelles', null,
   'Valeurs saisies par toi.', null, 'user');

-- -----------------------------------------------------------------------------
-- Aliments. owner_user_id null : référentiel public (CIQUAL), jamais modifiable par le client.
-- Valeurs pour 100 g (ou 100 ml si basis = 'ml') ; null = inconnu, jamais 0.
-- -----------------------------------------------------------------------------
create table public.food_items (
  id               uuid primary key default gen_random_uuid(),
  owner_user_id    uuid default auth.uid() references auth.users (id) on delete cascade,
  source_code      text not null references public.food_sources (code),
  source_version   text check (char_length(source_version) <= 32),
  external_id      text check (char_length(external_id) <= 64),
  barcode          text check (barcode ~ '^\d{8,14}$'),
  name             text not null check (char_length(name) between 1 and 200),
  brand            text check (char_length(brand) between 1 and 80),
  category         text check (char_length(category) <= 120),
  basis            text not null default 'g' check (basis in ('g', 'ml')),
  density_g_per_ml numeric(4, 3) check (density_g_per_ml between 0.2 and 3),
  energy_kcal      numeric(5, 1) check (energy_kcal between 0 and 950),
  protein_g        numeric(6, 3) check (protein_g between 0 and 100),
  carbs_g          numeric(6, 3) check (carbs_g between 0 and 100),
  sugars_g         numeric(6, 3) check (sugars_g between 0 and 100),
  fat_g            numeric(6, 3) check (fat_g between 0 and 100),
  sat_fat_g        numeric(6, 3) check (sat_fat_g between 0 and 100),
  fiber_g          numeric(6, 3) check (fiber_g between 0 and 100),
  salt_g           numeric(6, 3) check (salt_g between 0 and 100),
  alcohol_g        numeric(6, 3) check (alcohol_g between 0 and 100),
  micros           jsonb not null default '{}'::jsonb
                   check (jsonb_typeof(micros) = 'object' and pg_column_size(micros) <= 2048),
  data_quality     public.data_quality not null default 'declared',
  confidence       numeric(3, 2) check (confidence between 0 and 1),
  imported_at      timestamptz,
  search_text      text generated always as (public.fold_search(name || ' ' || coalesce(brand, ''))) stored,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (owner_user_id is not null or source_code <> 'user'),
  check (source_code <> 'off' or barcode is not null)
);
comment on column public.food_items.owner_user_id is
  'null : référentiel public (CIQUAL). Sinon aliment personnel ou copie personnelle d''un produit scanné.';
comment on column public.food_items.data_quality is
  'CIQUAL : measured (composition de référence, avec indice de confiance). Étiquette ou saisie : declared.';
comment on column public.food_items.confidence is
  'CIQUAL : moyenne des indices de confiance A-D (1 ; 0,75 ; 0,5 ; 0,25) de l''énergie et des macronutriments.';
create unique index food_items_reference_key on public.food_items (source_code, external_id)
  where owner_user_id is null;
create unique index food_items_owner_barcode_key on public.food_items (owner_user_id, barcode)
  where owner_user_id is not null and barcode is not null;
create index food_items_owner_idx on public.food_items (owner_user_id) where owner_user_id is not null;
create index food_items_search_idx on public.food_items using gin (search_text extensions.gin_trgm_ops);

-- Écritures client : seulement ses propres aliments, toujours « déclarés ».
create function private.prepare_food_item()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.owner_user_id is not null then
    if new.source_code not in ('user', 'off') then
      raise exception 'source réservée au référentiel' using errcode = 'insufficient_privilege';
    end if;
    new.data_quality := 'declared';
    new.confidence := null;
    new.source_version := null;
    if tg_op = 'INSERT' then
      new.imported_at := case when new.source_code = 'off' then now() else null end;
    end if;
  end if;
  return new;
end;
$$;
create trigger food_items_prepare before insert or update on public.food_items
  for each row execute function private.prepare_food_item();
create trigger food_items_updated_at before update on public.food_items
  for each row execute function private.set_updated_at();

alter table public.food_items enable row level security;
revoke all on public.food_items from anon, authenticated;
grant select, delete on public.food_items to authenticated;
grant insert (id, source_code, external_id, barcode, name, brand, category, basis, density_g_per_ml,
              energy_kcal, protein_g, carbs_g, sugars_g, fat_g, sat_fat_g, fiber_g, salt_g,
              alcohol_g, micros)
  on public.food_items to authenticated;
grant update (name, brand, category, basis, density_g_per_ml, energy_kcal, protein_g, carbs_g,
              sugars_g, fat_g, sat_fat_g, fiber_g, salt_g, alcohol_g, micros)
  on public.food_items to authenticated;
create policy "food_items: lecture du référentiel et des siens"
  on public.food_items for select to authenticated
  using (owner_user_id is null or owner_user_id = (select auth.uid()));
create policy "food_items: ajout par le propriétaire"
  on public.food_items for insert to authenticated
  with check (owner_user_id = (select auth.uid()));
create policy "food_items: modification par le propriétaire"
  on public.food_items for update to authenticated
  using (owner_user_id = (select auth.uid()))
  with check (owner_user_id = (select auth.uid()));
create policy "food_items: suppression par le propriétaire"
  on public.food_items for delete to authenticated
  using (owner_user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Portions nommées (« 1 tranche » = 30 g). Référentiel (owner null) ou personnelles.
-- -----------------------------------------------------------------------------
create table public.food_portions (
  id            uuid primary key default gen_random_uuid(),
  food_item_id  uuid not null references public.food_items (id) on delete cascade,
  owner_user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  label         text not null check (char_length(label) between 1 and 40),
  grams         numeric(7, 2) not null check (grams between 0.1 and 5000),
  created_at    timestamptz not null default now()
);
create index food_portions_food_idx on public.food_portions (food_item_id);

create function private.check_food_portion_ref()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.owner_user_id is not null and not exists (select 1 from public.food_items f where f.id = new.food_item_id
                    and (f.owner_user_id is null or f.owner_user_id = new.owner_user_id)) then
    raise exception 'aliment introuvable' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;
create trigger food_portions_ref before insert on public.food_portions
  for each row execute function private.check_food_portion_ref();
alter table public.food_portions enable row level security;
revoke all on public.food_portions from anon, authenticated;
grant select, delete on public.food_portions to authenticated;
grant insert (food_item_id, label, grams) on public.food_portions to authenticated;
create policy "food_portions: lecture du référentiel et des siennes"
  on public.food_portions for select to authenticated
  using (owner_user_id is null or owner_user_id = (select auth.uid()));
create policy "food_portions: ajout par le propriétaire"
  on public.food_portions for insert to authenticated
  with check (owner_user_id = (select auth.uid()));
create policy "food_portions: suppression par le propriétaire"
  on public.food_portions for delete to authenticated
  using (owner_user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Recettes personnelles
-- -----------------------------------------------------------------------------
create table public.recipes (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 80),
  servings        numeric(5, 2) not null default 1 check (servings between 0.5 and 100),
  cooked_weight_g numeric(7, 1) check (cooked_weight_g between 1 and 50000),
  notes           text check (char_length(notes) <= 2000),
  is_favorite     boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
comment on column public.recipes.cooked_weight_g is
  'Poids total après cuisson, facultatif : sert au calcul pour 100 g de plat cuit (facteur de rendement).';
create index recipes_user_idx on public.recipes (user_id, name);
create trigger recipes_updated_at before update on public.recipes
  for each row execute function private.set_updated_at();
alter table public.recipes enable row level security;
revoke all on public.recipes from anon, authenticated;
grant select, delete on public.recipes to authenticated;
grant insert (id, name, servings, cooked_weight_g, notes, is_favorite) on public.recipes to authenticated;
grant update (name, servings, cooked_weight_g, notes, is_favorite) on public.recipes to authenticated;
create policy "recipes: accès du propriétaire"
  on public.recipes for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create table public.recipe_ingredients (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recipe_id     uuid not null references public.recipes (id) on delete cascade,
  food_item_id  uuid not null references public.food_items (id) on delete restrict,
  quantity      numeric(8, 2) not null check (quantity > 0 and quantity <= 20000),
  unit          text not null check (unit in ('g', 'ml', 'portion', 'serving')),
  portion_label text check (char_length(portion_label) between 1 and 40),
  grams         numeric(8, 1) not null check (grams between 0.1 and 20000),
  position      smallint not null default 1 check (position between 1 and 200),
  created_at    timestamptz not null default now(),
  check (unit <> 'serving')
);
create index recipe_ingredients_recipe_idx on public.recipe_ingredients (recipe_id, position);
create index recipe_ingredients_food_idx on public.recipe_ingredients (food_item_id);

create function private.check_recipe_ingredient_refs()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.recipes r where r.id = new.recipe_id and r.user_id = new.user_id) then
    raise exception 'recette introuvable' using errcode = 'foreign_key_violation';
  end if;
  if not exists (select 1 from public.food_items f where f.id = new.food_item_id
                    and (f.owner_user_id is null or f.owner_user_id = new.user_id)) then
    raise exception 'aliment introuvable' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;
create trigger recipe_ingredients_refs before insert or update on public.recipe_ingredients
  for each row execute function private.check_recipe_ingredient_refs();
-- Toucher la recette : son updated_at reflète la dernière modification d'un ingrédient.
create function private.touch_recipe()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.recipes set updated_at = now()
  where id = case when tg_op = 'DELETE' then old.recipe_id else new.recipe_id end;
  return null;
end;
$$;
create trigger recipe_ingredients_touch after insert or update or delete on public.recipe_ingredients
  for each row execute function private.touch_recipe();
alter table public.recipe_ingredients enable row level security;
revoke all on public.recipe_ingredients from anon, authenticated;
grant select, delete on public.recipe_ingredients to authenticated;
grant insert (recipe_id, food_item_id, quantity, unit, portion_label, grams, position)
  on public.recipe_ingredients to authenticated;
grant update (food_item_id, quantity, unit, portion_label, grams, position)
  on public.recipe_ingredients to authenticated;
create policy "recipe_ingredients: accès du propriétaire"
  on public.recipe_ingredients for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Favoris : un aliment (du référentiel ou personnel)
-- -----------------------------------------------------------------------------
create table public.food_favorites (
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  food_item_id uuid not null references public.food_items (id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (user_id, food_item_id)
);
create function private.check_food_favorite_ref()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.food_items f where f.id = new.food_item_id
                    and (f.owner_user_id is null or f.owner_user_id = new.user_id)) then
    raise exception 'aliment introuvable' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;
create trigger food_favorites_ref before insert on public.food_favorites
  for each row execute function private.check_food_favorite_ref();
alter table public.food_favorites enable row level security;
revoke all on public.food_favorites from anon, authenticated;
grant select, delete on public.food_favorites to authenticated;
grant insert (food_item_id) on public.food_favorites to authenticated;
create policy "food_favorites: accès du propriétaire"
  on public.food_favorites for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Types de journée et objectifs (cahier § 8.3). Carb cycling : carb_level LOW / MODERATE / HIGH.
-- Chaque champ d'objectif est facultatif ; la cohérence kcal / macros est vérifiée par le moteur.
-- -----------------------------------------------------------------------------
create table public.nutrition_day_types (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name              text not null check (char_length(name) between 1 and 40),
  category          text not null default 'custom'
                    check (category in ('rest', 'running', 'strength', 'tennis', 'recovery', 'custom')),
  carb_level        text check (carb_level in ('low', 'moderate', 'high')),
  energy_kcal       integer check (energy_kcal between 800 and 8000),
  protein_g         numeric(5, 1) check (protein_g between 0 and 500),
  carbs_g           numeric(5, 1) check (carbs_g between 0 and 1500),
  fat_g             numeric(5, 1) check (fat_g between 0 and 400),
  fiber_g           numeric(5, 1) check (fiber_g between 0 and 150),
  water_ml          integer check (water_ml between 0 and 10000),
  meal_split        jsonb not null default '{}'::jsonb
                    check (jsonb_typeof(meal_split) = 'object' and pg_column_size(meal_split) <= 512),
  origin            text not null default 'manual' check (origin in ('manual', 'engine')),
  algorithm_version text check (char_length(algorithm_version) <= 64),
  rationale         text check (char_length(rationale) <= 2000),
  is_default        boolean not null default false,
  position          smallint not null default 1 check (position between 1 and 50),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (user_id, name)
);
comment on column public.nutrition_day_types.meal_split is
  'Répartition facultative de l''énergie par prise, en % : {"breakfast": 25, "lunch": 35, ...}.';
comment on column public.nutrition_day_types.origin is
  'engine : proposition du moteur nutritionnel validée par l''utilisateur (algorithm_version, rationale).';
comment on column public.nutrition_day_types.is_default is
  'Type appliqué aux jours sans plan. Le moteur ne choisit jamais seul un type plus bas.';
create unique index nutrition_day_types_default_key on public.nutrition_day_types (user_id)
  where is_default;
create trigger nutrition_day_types_updated_at before update on public.nutrition_day_types
  for each row execute function private.set_updated_at();

-- Historique des objectifs : chaque création, modification ou suppression, avec son contenu.
create table public.nutrition_target_history (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  day_type_id uuid,
  op          text not null check (op in ('insert', 'update', 'delete')),
  snapshot    jsonb not null,
  changed_at  timestamptz not null default now()
);
create index nutrition_target_history_user_idx
  on public.nutrition_target_history (user_id, changed_at desc);
create trigger nutrition_target_history_append_only
  before update or delete on public.nutrition_target_history
  for each row when (pg_trigger_depth() = 0)
  execute function private.forbid_mutation();
alter table public.nutrition_target_history enable row level security;
revoke all on public.nutrition_target_history from anon, authenticated;
grant select on public.nutrition_target_history to authenticated;
create policy "nutrition_target_history: lecture du propriétaire"
  on public.nutrition_target_history for select to authenticated
  using (user_id = (select auth.uid()));

create function private.log_target_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rec public.nutrition_day_types := case when tg_op = 'DELETE' then old else new end;
begin
  if tg_op = 'UPDATE' and (to_jsonb(old) - 'updated_at' - 'position')
                          = (to_jsonb(new) - 'updated_at' - 'position') then
    return null;
  end if;
  insert into public.nutrition_target_history (user_id, day_type_id, op, snapshot)
  values (rec.user_id, rec.id, lower(tg_op),
          to_jsonb(rec) - 'user_id' - 'created_at' - 'updated_at');
  return null;
end;
$$;
create trigger nutrition_day_types_history after insert or update or delete on public.nutrition_day_types
  for each row execute function private.log_target_change();
create trigger nutrition_day_types_event after insert or update or delete on public.nutrition_day_types
  for each statement execute function private.emit_profile_event('nutrition.targets_changed');

alter table public.nutrition_day_types enable row level security;
revoke all on public.nutrition_day_types from anon, authenticated;
grant select, delete on public.nutrition_day_types to authenticated;
grant insert (id, name, category, carb_level, energy_kcal, protein_g, carbs_g, fat_g, fiber_g, water_ml,
              meal_split, origin, algorithm_version, rationale, is_default, position)
  on public.nutrition_day_types to authenticated;
grant update (name, category, carb_level, energy_kcal, protein_g, carbs_g, fat_g, fiber_g, water_ml,
              meal_split, origin, algorithm_version, rationale, is_default, position)
  on public.nutrition_day_types to authenticated;
create policy "nutrition_day_types: accès du propriétaire"
  on public.nutrition_day_types for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Modèles : journée type (kind = day) ou repas favori (kind = meal)
-- -----------------------------------------------------------------------------
create table public.nutrition_templates (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('day', 'meal')),
  name        text not null check (char_length(name) between 1 and 60),
  category    text check (category in ('rest', 'running', 'strength', 'tennis', 'recovery', 'custom')),
  day_type_id uuid references public.nutrition_day_types (id) on delete set null,
  meal_slot   text check (meal_slot in ('breakfast', 'snack', 'lunch', 'pre_workout', 'post_workout',
                                        'dinner', 'custom')),
  notes       text check (char_length(notes) <= 1000),
  is_favorite boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (kind = 'day' or (category is null and day_type_id is null))
);
create index nutrition_templates_user_idx on public.nutrition_templates (user_id, kind, name);
create trigger nutrition_templates_updated_at before update on public.nutrition_templates
  for each row execute function private.set_updated_at();

create function private.check_template_refs()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.day_type_id is not null and not exists (
    select 1 from public.nutrition_day_types d where d.id = new.day_type_id and d.user_id = new.user_id
  ) then
    raise exception 'type de journée introuvable' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;
create trigger nutrition_templates_refs before insert or update on public.nutrition_templates
  for each row execute function private.check_template_refs();
alter table public.nutrition_templates enable row level security;
revoke all on public.nutrition_templates from anon, authenticated;
grant select, delete on public.nutrition_templates to authenticated;
grant insert (id, kind, name, category, day_type_id, meal_slot, notes, is_favorite)
  on public.nutrition_templates to authenticated;
grant update (name, category, day_type_id, meal_slot, notes, is_favorite)
  on public.nutrition_templates to authenticated;
create policy "nutrition_templates: accès du propriétaire"
  on public.nutrition_templates for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Lignes communes aux modèles et au plan : un aliment OU une recette, une quantité résolue en g.
create table public.nutrition_template_items (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  template_id   uuid not null references public.nutrition_templates (id) on delete cascade,
  meal_slot     text not null check (meal_slot in ('breakfast', 'snack', 'lunch', 'pre_workout',
                                                   'post_workout', 'dinner', 'custom')),
  meal_label    text check (char_length(meal_label) between 1 and 40),
  food_item_id  uuid references public.food_items (id) on delete restrict,
  recipe_id     uuid references public.recipes (id) on delete restrict,
  quantity      numeric(8, 2) not null check (quantity > 0 and quantity <= 20000),
  unit          text not null check (unit in ('g', 'ml', 'portion', 'serving')),
  portion_label text check (char_length(portion_label) between 1 and 40),
  grams         numeric(8, 1) not null check (grams between 0.1 and 20000),
  position      smallint not null default 1 check (position between 1 and 200),
  created_at    timestamptz not null default now(),
  check (num_nonnulls(food_item_id, recipe_id) = 1),
  check (meal_label is null or meal_slot = 'custom')
);
create index nutrition_template_items_template_idx on public.nutrition_template_items (template_id);

-- Contrôle des références d'une ligne (aliment visible ou recette à soi ; parent à soi).
create function private.check_food_line_refs()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  rec jsonb := to_jsonb(new);
begin
  if tg_table_name = 'nutrition_template_items' and not exists (
    select 1 from public.nutrition_templates t
    where t.id = (rec ->> 'template_id')::uuid and t.user_id = new.user_id
  ) then
    raise exception 'modèle introuvable' using errcode = 'foreign_key_violation';
  end if;
  if tg_table_name = 'nutrition_plan_items' and not exists (
    select 1 from public.nutrition_plan_days d
    where d.id = (rec ->> 'plan_day_id')::uuid and d.user_id = new.user_id
  ) then
    raise exception 'jour planifié introuvable' using errcode = 'foreign_key_violation';
  end if;
  if (rec ->> 'food_item_id') is not null
     and not exists (select 1 from public.food_items f where f.id = (rec ->> 'food_item_id')::uuid
                     and (f.owner_user_id is null or f.owner_user_id = new.user_id)) then
    raise exception 'aliment introuvable' using errcode = 'foreign_key_violation';
  end if;
  if (rec ->> 'recipe_id') is not null and not exists (
    select 1 from public.recipes r where r.id = (rec ->> 'recipe_id')::uuid and r.user_id = new.user_id
  ) then
    raise exception 'recette introuvable' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;
create trigger nutrition_template_items_refs before insert or update on public.nutrition_template_items
  for each row execute function private.check_food_line_refs();
alter table public.nutrition_template_items enable row level security;
revoke all on public.nutrition_template_items from anon, authenticated;
grant select, delete on public.nutrition_template_items to authenticated;
grant insert (template_id, meal_slot, meal_label, food_item_id, recipe_id, quantity, unit,
              portion_label, grams, position)
  on public.nutrition_template_items to authenticated;
grant update (meal_slot, meal_label, quantity, unit, portion_label, grams, position)
  on public.nutrition_template_items to authenticated;
create policy "nutrition_template_items: accès du propriétaire"
  on public.nutrition_template_items for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Plan nutritionnel daté (cahier § 7.8) : type de journée et repas prévus d'une date.
-- Relié au calendrier sportif par la date (les séances prévues du jour sont lues à côté).
-- -----------------------------------------------------------------------------
create table public.nutrition_plan_days (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_date  date not null,
  day_type_id uuid references public.nutrition_day_types (id) on delete set null,
  template_id uuid references public.nutrition_templates (id) on delete set null,
  notes       text check (char_length(notes) <= 1000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, local_date)
);
comment on column public.nutrition_plan_days.template_id is
  'Journée type d''origine (les repas sont copiés : modifier le plan ne modifie pas le modèle).';
create trigger nutrition_plan_days_updated_at before update on public.nutrition_plan_days
  for each row execute function private.set_updated_at();
create function private.check_plan_day_refs()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.day_type_id is not null and not exists (
    select 1 from public.nutrition_day_types d where d.id = new.day_type_id and d.user_id = new.user_id
  ) then
    raise exception 'type de journée introuvable' using errcode = 'foreign_key_violation';
  end if;
  if new.template_id is not null and not exists (
    select 1 from public.nutrition_templates t where t.id = new.template_id and t.user_id = new.user_id
  ) then
    raise exception 'modèle introuvable' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;
create trigger nutrition_plan_days_refs before insert or update on public.nutrition_plan_days
  for each row execute function private.check_plan_day_refs();
create trigger nutrition_plan_days_event after insert or update or delete on public.nutrition_plan_days
  for each statement execute function private.emit_profile_event('nutrition.plan_changed');
alter table public.nutrition_plan_days enable row level security;
revoke all on public.nutrition_plan_days from anon, authenticated;
grant select, delete on public.nutrition_plan_days to authenticated;
grant insert (id, local_date, day_type_id, template_id, notes) on public.nutrition_plan_days to authenticated;
grant update (day_type_id, template_id, notes) on public.nutrition_plan_days to authenticated;
create policy "nutrition_plan_days: accès du propriétaire"
  on public.nutrition_plan_days for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create table public.nutrition_plan_items (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_day_id   uuid not null references public.nutrition_plan_days (id) on delete cascade,
  meal_slot     text not null check (meal_slot in ('breakfast', 'snack', 'lunch', 'pre_workout',
                                                   'post_workout', 'dinner', 'custom')),
  meal_label    text check (char_length(meal_label) between 1 and 40),
  food_item_id  uuid references public.food_items (id) on delete cascade,
  recipe_id     uuid references public.recipes (id) on delete cascade,
  quantity      numeric(8, 2) not null check (quantity > 0 and quantity <= 20000),
  unit          text not null check (unit in ('g', 'ml', 'portion', 'serving')),
  portion_label text check (char_length(portion_label) between 1 and 40),
  grams         numeric(8, 1) not null check (grams between 0.1 and 20000),
  position      smallint not null default 1 check (position between 1 and 200),
  created_at    timestamptz not null default now(),
  check (num_nonnulls(food_item_id, recipe_id) = 1),
  check (meal_label is null or meal_slot = 'custom')
);
create index nutrition_plan_items_day_idx on public.nutrition_plan_items (plan_day_id);
create trigger nutrition_plan_items_refs before insert or update on public.nutrition_plan_items
  for each row execute function private.check_food_line_refs();
alter table public.nutrition_plan_items enable row level security;
revoke all on public.nutrition_plan_items from anon, authenticated;
grant select, delete on public.nutrition_plan_items to authenticated;
grant insert (plan_day_id, meal_slot, meal_label, food_item_id, recipe_id, quantity, unit,
              portion_label, grams, position)
  on public.nutrition_plan_items to authenticated;
grant update (meal_slot, meal_label, quantity, unit, portion_label, grams, position)
  on public.nutrition_plan_items to authenticated;
create policy "nutrition_plan_items: accès du propriétaire"
  on public.nutrition_plan_items for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Journal alimentaire. Les valeurs sont figées à la saisie (calculées par le moteur à partir de
-- l'aliment ou de la recette) : modifier ou supprimer l'aliment ne réécrit pas l'historique.
-- -----------------------------------------------------------------------------
create table public.food_entries (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_date        date not null,
  meal_slot         text not null check (meal_slot in ('breakfast', 'snack', 'lunch', 'pre_workout',
                                                       'post_workout', 'dinner', 'custom')),
  meal_label        text check (char_length(meal_label) between 1 and 40),
  consumed_time     time,
  food_item_id      uuid references public.food_items (id) on delete set null,
  recipe_id         uuid references public.recipes (id) on delete set null,
  plan_item_id      uuid references public.nutrition_plan_items (id) on delete set null,
  quantity          numeric(8, 2) not null check (quantity > 0 and quantity <= 20000),
  unit              text not null check (unit in ('g', 'ml', 'portion', 'serving')),
  portion_label     text check (char_length(portion_label) between 1 and 40),
  grams             numeric(8, 1) not null check (grams between 0.1 and 20000),
  name              text not null check (char_length(name) between 1 and 200),
  brand             text check (char_length(brand) between 1 and 80),
  source_code       text references public.food_sources (code),
  energy_kcal       numeric(7, 1) check (energy_kcal between 0 and 20000),
  protein_g         numeric(7, 2) check (protein_g between 0 and 2000),
  carbs_g           numeric(7, 2) check (carbs_g between 0 and 2000),
  sugars_g          numeric(7, 2) check (sugars_g between 0 and 2000),
  fat_g             numeric(7, 2) check (fat_g between 0 and 2000),
  sat_fat_g         numeric(7, 2) check (sat_fat_g between 0 and 2000),
  fiber_g           numeric(7, 2) check (fiber_g between 0 and 2000),
  salt_g            numeric(7, 2) check (salt_g between 0 and 2000),
  alcohol_g         numeric(7, 2) check (alcohol_g between 0 and 2000),
  micros            jsonb not null default '{}'::jsonb
                    check (jsonb_typeof(micros) = 'object' and pg_column_size(micros) <= 2048),
  algorithm_version text check (char_length(algorithm_version) <= 64),
  -- Traçabilité (cahier § 3.3) : saisie manuelle ; la photo (Phase 9) sera ai_estimate + pending.
  source_type       public.source_type not null default 'manual',
  validation_status public.validation_status not null default 'validated',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (meal_label is null or meal_slot = 'custom')
);
comment on column public.food_entries.grams is 'Quantité résolue en grammes (ou ml) par le moteur.';
comment on column public.food_entries.plan_item_id is 'Repas prévu dont cette saisie est la réalisation.';
create index food_entries_user_date_idx on public.food_entries (user_id, local_date);
create index food_entries_user_food_idx on public.food_entries (user_id, food_item_id, created_at desc);

create function private.prepare_food_entry()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and num_nonnulls(new.food_item_id, new.recipe_id) <> 1 then
    raise exception 'un aliment ou une recette' using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' and new.food_item_id is not null and new.recipe_id is not null then
    raise exception 'un aliment ou une recette' using errcode = 'check_violation';
  end if;
  if new.food_item_id is not null and new.food_item_id is distinct from
       (case when tg_op = 'UPDATE' then old.food_item_id end)
     and not exists (select 1 from public.food_items f where f.id = new.food_item_id
                    and (f.owner_user_id is null or f.owner_user_id = new.user_id)) then
    raise exception 'aliment introuvable' using errcode = 'foreign_key_violation';
  end if;
  if new.recipe_id is not null and new.recipe_id is distinct from
       (case when tg_op = 'UPDATE' then old.recipe_id end)
     and not exists (select 1 from public.recipes r where r.id = new.recipe_id and r.user_id = new.user_id) then
    raise exception 'recette introuvable' using errcode = 'foreign_key_violation';
  end if;
  if new.plan_item_id is not null and new.plan_item_id is distinct from
       (case when tg_op = 'UPDATE' then old.plan_item_id end)
     and not exists (
       select 1 from public.nutrition_plan_items p where p.id = new.plan_item_id and p.user_id = new.user_id
     ) then
    raise exception 'repas prévu introuvable' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;
create trigger food_entries_prepare before insert or update on public.food_entries
  for each row execute function private.prepare_food_entry();
create trigger food_entries_updated_at before update on public.food_entries
  for each row execute function private.set_updated_at();
create trigger food_entries_event after insert or update or delete on public.food_entries
  for each statement execute function private.emit_profile_event('nutrition.entry_changed');
alter table public.food_entries enable row level security;
revoke all on public.food_entries from anon, authenticated;
grant select, delete on public.food_entries to authenticated;
-- source_type et validation_status : réservés au serveur (reconnaissance photo, Phase 9).
grant insert (local_date, meal_slot, meal_label, consumed_time, food_item_id, recipe_id, plan_item_id,
              quantity, unit, portion_label, grams, name, brand, source_code, energy_kcal, protein_g,
              carbs_g, sugars_g, fat_g, sat_fat_g, fiber_g, salt_g, alcohol_g, micros,
              algorithm_version)
  on public.food_entries to authenticated;
grant update (local_date, meal_slot, meal_label, consumed_time, quantity, unit, portion_label, grams,
              energy_kcal, protein_g, carbs_g, sugars_g, fat_g, sat_fat_g, fiber_g, salt_g, alcohol_g,
              micros, algorithm_version)
  on public.food_entries to authenticated;
create policy "food_entries: accès du propriétaire"
  on public.food_entries for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Hydratation déclarée (facultative)
-- -----------------------------------------------------------------------------
create table public.hydration_logs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_date date not null,
  volume_ml  integer not null check (volume_ml between 10 and 5000),
  created_at timestamptz not null default now()
);
create index hydration_logs_user_date_idx on public.hydration_logs (user_id, local_date);
alter table public.hydration_logs enable row level security;
revoke all on public.hydration_logs from anon, authenticated;
grant select, delete on public.hydration_logs to authenticated;
grant insert (local_date, volume_ml) on public.hydration_logs to authenticated;
create policy "hydration_logs: accès du propriétaire"
  on public.hydration_logs for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Recherche d'aliments : les siens d'abord, puis correspondance du début du nom, puis similarité.
-- security invoker : la RLS limite les résultats au référentiel et aux aliments de l'appelant.
-- -----------------------------------------------------------------------------
create function public.search_foods(p_query text, p_limit integer default 30)
returns setof public.food_items
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (select public.fold_search(trim(p_query)) as t)
  select f.* from public.food_items f, q
  where char_length(q.t) >= 2
    and (f.search_text like '%' || replace(replace(q.t, '%', ''), '_', '') || '%'
         or extensions.similarity(f.search_text, q.t) > 0.3)
  order by (f.owner_user_id is not null) desc,
           (f.search_text like replace(replace(q.t, '%', ''), '_', '') || '%') desc,
           extensions.similarity(f.search_text, q.t) desc,
           char_length(f.name),
           f.name
  limit least(greatest(coalesce(p_limit, 30), 1), 100)
$$;
revoke all on function public.search_foods(text, integer) from public, anon;
grant execute on function public.search_foods(text, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- Duplication d'une recette (avec ses ingrédients) ou d'un modèle (avec ses lignes).
-- -----------------------------------------------------------------------------
create function public.duplicate_recipe(p_id uuid, p_name text default null)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r public.recipes;
  v_id uuid;
begin
  select * into r from public.recipes where id = p_id;
  if not found then
    raise exception 'recette introuvable' using errcode = 'no_data_found';
  end if;
  insert into public.recipes (name, servings, cooked_weight_g, notes)
  values (coalesce(nullif(trim(p_name), ''), left(r.name || ' (copie)', 80)), r.servings,
          r.cooked_weight_g, r.notes)
  returning id into v_id;
  insert into public.recipe_ingredients (recipe_id, food_item_id, quantity, unit, portion_label, grams, position)
  select v_id, i.food_item_id, i.quantity, i.unit, i.portion_label, i.grams, i.position
  from public.recipe_ingredients i where i.recipe_id = p_id;
  return v_id;
end;
$$;
revoke all on function public.duplicate_recipe(uuid, text) from public, anon;
grant execute on function public.duplicate_recipe(uuid, text) to authenticated;

create function public.duplicate_template(p_id uuid, p_name text default null)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  t public.nutrition_templates;
  v_id uuid;
begin
  select * into t from public.nutrition_templates where id = p_id;
  if not found then
    raise exception 'modèle introuvable' using errcode = 'no_data_found';
  end if;
  insert into public.nutrition_templates (kind, name, category, day_type_id, meal_slot, notes)
  values (t.kind, coalesce(nullif(trim(p_name), ''), left(t.name || ' (copie)', 60)), t.category,
          t.day_type_id, t.meal_slot, t.notes)
  returning id into v_id;
  insert into public.nutrition_template_items (template_id, meal_slot, meal_label, food_item_id,
    recipe_id, quantity, unit, portion_label, grams, position)
  select v_id, i.meal_slot, i.meal_label, i.food_item_id, i.recipe_id, i.quantity, i.unit,
    i.portion_label, i.grams, i.position
  from public.nutrition_template_items i where i.template_id = p_id;
  return v_id;
end;
$$;
revoke all on function public.duplicate_template(uuid, text) from public, anon;
grant execute on function public.duplicate_template(uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Affecter une journée type à des dates (cahier § 7.8). Les repas sont copiés dans le plan.
-- p_replace : remplace les repas déjà prévus ces jours-là ; sinon les ajoute.
-- Un modèle de repas (kind = meal) s'ajoute à la prise p_slot (ou à la sienne).
-- -----------------------------------------------------------------------------
create function public.apply_nutrition_template(
  p_template_id uuid,
  p_dates date[],
  p_replace boolean default true,
  p_slot text default null
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  t public.nutrition_templates;
  d date;
  v_day uuid;
  n integer := 0;
begin
  if (select auth.uid()) is null then
    raise exception 'authentification requise' using errcode = 'insufficient_privilege';
  end if;
  select * into t from public.nutrition_templates where id = p_template_id;
  if not found then
    raise exception 'modèle introuvable' using errcode = 'no_data_found';
  end if;
  if p_dates is null or cardinality(p_dates) = 0 or cardinality(p_dates) > 62 then
    raise exception 'entre 1 et 62 dates' using errcode = 'invalid_parameter_value';
  end if;
  foreach d in array (select array_agg(distinct x) from unnest(p_dates) x) loop
    insert into public.nutrition_plan_days (local_date, day_type_id, template_id)
    values (d, case when t.kind = 'day' then t.day_type_id end,
            case when t.kind = 'day' then t.id end)
    on conflict (user_id, local_date) do update set
      day_type_id = case when t.kind = 'day' and (p_replace or public.nutrition_plan_days.day_type_id is null)
                         then coalesce(t.day_type_id, public.nutrition_plan_days.day_type_id)
                         else public.nutrition_plan_days.day_type_id end,
      template_id = case when t.kind = 'day' and p_replace then t.id
                         else public.nutrition_plan_days.template_id end
    returning id into v_day;
    if p_replace and t.kind = 'day' then
      delete from public.nutrition_plan_items where plan_day_id = v_day;
    end if;
    insert into public.nutrition_plan_items (plan_day_id, meal_slot, meal_label, food_item_id, recipe_id,
      quantity, unit, portion_label, grams, position)
    select v_day,
           case when t.kind = 'meal' then coalesce(p_slot, t.meal_slot, i.meal_slot) else i.meal_slot end,
           case when t.kind = 'meal' and coalesce(p_slot, t.meal_slot, i.meal_slot) <> 'custom' then null
                else i.meal_label end,
           i.food_item_id, i.recipe_id, i.quantity, i.unit, i.portion_label, i.grams, i.position
    from public.nutrition_template_items i where i.template_id = t.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.apply_nutrition_template(uuid, date[], boolean, text) from public, anon;
grant execute on function public.apply_nutrition_template(uuid, date[], boolean, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Versions d'algorithmes livrées par cette phase (miroir de ALGORITHMS, nutrition-engine)
-- -----------------------------------------------------------------------------
insert into public.algorithm_versions (algorithm_id, version, description) values
  ('nutrition.portion', '1.0.0',
   'Quantité résolue en grammes (g, ml avec densité, portion nommée, part de recette) et valeurs = valeur pour 100 x grammes / 100 ; inconnu propagé, jamais 0.'),
  ('nutrition.recipe', '1.0.0',
   'Recette : somme des ingrédients, valeurs par part (total / parts) et pour 100 g (poids cuit si saisi, sinon poids cru).'),
  ('nutrition.day_totals', '1.0.0',
   'Totaux par repas et par journée, moyenne sur les jours saisis avec le nombre de jours couverts.'),
  ('nutrition.energy_check', '1.0.0',
   'Énergie recalculée (4 kcal/g protéines et glucides, 9 lipides, 2 fibres, 7 alcool, UE 1169/2011) comparée à l''énergie annoncée, tolérance 10 % ou 15 kcal.'),
  ('nutrition.needs', '1.0.0',
   'Métabolisme de base (Mifflin-St Jeor par défaut, Harris-Benedict révisée, Katch-McArdle si masse maigre) x niveau d''activité physique ; estimations.'),
  ('nutrition.targets', '1.0.0',
   'Objectifs : protéines et lipides en g/kg, glucides par différence, contrôle 4P + 4G + 9L = kcal à 2 % ; énergie jamais sous le métabolisme de base, déficit plafonné à 20 %.'),
  ('nutrition.carb_cycling', '1.0.0',
   'Journées LOW / MODERATE / HIGH : glucides en g/kg par niveau, protéines et lipides constants.'),
  ('nutrition.day_type_suggestion', '1.0.0',
   'Suggestion d''un type de journée d''après les séances prévues (sport, durée, effort) ; jamais appliquée sans validation, jamais plus basse que le type par défaut sans séance.'),
  ('nutrition.plan_vs_actual', '1.0.0',
   'Écarts prévu / réel par repas et par nutriment, jours non planifiés, repas prévus non saisis.'),
  ('nutrition.review', '1.0.0',
   'Bilan d''une période : moyennes sur les jours saisis, écart aux objectifs du type de chaque jour, répartition par repas, régularité.')
on conflict do nothing;
