-- =============================================================================
-- Tandem — migration : photo de repas (Phase 9 ; cahier § 7.1 ; dossier Phase 0 § 13.4 et
-- § 14, tableau de conservation)
--   * Photos dans un bucket Storage privé (meal-photos/<user_id>/<analyse>.jpg), déposées par
--     l'Edge Function meal-photo ; lisibles par leur propriétaire seulement, et seulement
--     pendant 30 jours sauf s'il choisit de la garder.
--   * meal_photo_analyses : résultat de la reconnaissance (aliments, grammes estimés avec
--     fourchette, confiance, correspondances dans la base) et décision de l'utilisateur.
--     Écrite par le serveur ; l'utilisateur ne change que « garder la photo ».
--   * Rien n'entre au journal sans validation : confirm_meal_photo enregistre les lignes
--     corrigées par l'utilisateur (source ai_estimate, validées), en une transaction.
--   * Retrait du consentement « photos » : effacement des analyses (et la photo devient
--     illisible ; l'app et le serveur suppriment les fichiers).
-- Mêmes conventions que les migrations précédentes.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Analyses
-- -----------------------------------------------------------------------------
create table public.meal_photo_analyses (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  local_date       date not null,
  meal_slot        text not null check (meal_slot in ('breakfast', 'snack', 'lunch', 'pre_workout',
                                                      'post_workout', 'dinner', 'custom')),
  meal_label       text check (char_length(meal_label) between 1 and 40),
  status           text not null default 'pending' check (status in ('pending', 'validated', 'discarded')),
  -- Chemin dans le bucket meal-photos ; null une fois la photo supprimée (ou jamais déposée).
  photo_path       text check (char_length(photo_path) <= 200),
  keep_photo       boolean not null default false,
  photo_deleted_at timestamptz,
  -- Éléments reconnus (nom, grammes estimés, fourchette, confiance, correspondances).
  items            jsonb not null default '[]'::jsonb
                   check (jsonb_typeof(items) = 'array' and pg_column_size(items) <= 65536),
  -- Questions du modèle quand la photo ne suffit pas (sauce, huile, portion cachée…).
  questions        text[] not null default '{}' check (cardinality(questions) <= 5),
  description      text check (char_length(description) <= 500),
  model            text check (char_length(model) <= 64),
  prompt_version   text check (char_length(prompt_version) <= 32),
  entry_count      smallint not null default 0 check (entry_count between 0 and 30),
  created_at       timestamptz not null default now(),
  decided_at       timestamptz,
  check ((status = 'pending') = (decided_at is null)),
  check (meal_label is null or meal_slot = 'custom')
);
comment on table public.meal_photo_analyses is
  'Reconnaissance d''une photo de repas : proposition du modèle (estimation) et décision de l''utilisateur. Les valeurs nutritionnelles sont calculées par le moteur à partir de la base, jamais par le modèle.';
create index meal_photo_analyses_user_idx on public.meal_photo_analyses (user_id, created_at desc);
alter table public.meal_photo_analyses enable row level security;
revoke all on public.meal_photo_analyses from anon, authenticated;
grant select, delete on public.meal_photo_analyses to authenticated;
grant update (keep_photo) on public.meal_photo_analyses to authenticated;
create policy "meal_photo_analyses: accès du propriétaire"
  on public.meal_photo_analyses for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Une saisie du journal garde le lien vers la photo d'où elle vient (historique).
alter table public.food_entries
  add column photo_analysis_id uuid references public.meal_photo_analyses (id) on delete set null;
create index food_entries_photo_idx on public.food_entries (photo_analysis_id)
  where photo_analysis_id is not null;

-- La consommation de l'IA de la photo est comptée avec celle des coachs.
alter table public.ai_usage drop constraint ai_usage_coach_check;
alter table public.ai_usage add constraint ai_usage_coach_check
  check (coach in ('nutrition', 'sport', 'photo'));

-- -----------------------------------------------------------------------------
-- Stockage des photos : bucket privé, un dossier par utilisateur. Le dépôt passe par l'Edge
-- Function (clé serveur) ; le propriétaire peut lire (30 jours, ou gardée) et supprimer.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('meal-photos', 'meal-photos', false, 4194304, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "meal-photos: lecture par le propriétaire (30 jours ou gardée)"
  on storage.objects for select to authenticated
  using (bucket_id = 'meal-photos'
         and (storage.foldername(name))[1] = (select auth.uid())::text
         -- Analyse du même utilisateur (RLS de la table), photo récente ou gardée.
         and exists (select 1 from public.meal_photo_analyses a
                     where a.photo_path = storage.objects.name
                       and (a.keep_photo or a.created_at > now() - interval '30 days')));
create policy "meal-photos: suppression par le propriétaire"
  on storage.objects for delete to authenticated
  using (bucket_id = 'meal-photos'
         and (storage.foldername(name))[1] = (select auth.uid())::text);

-- -----------------------------------------------------------------------------
-- Validation : les lignes corrigées par l'utilisateur entrent au journal en une fois.
-- Les valeurs sont celles du moteur (comme une saisie manuelle) ; la traçabilité indique une
-- estimation par l'IA validée par l'utilisateur.
-- -----------------------------------------------------------------------------
create function public.confirm_meal_photo(p_id uuid, p_entries jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  a public.meal_photo_analyses;
  n integer;
begin
  if uid is null then
    raise exception 'authentification requise' using errcode = 'insufficient_privilege';
  end if;
  select * into a from public.meal_photo_analyses where id = p_id and user_id = uid for update;
  if not found then
    raise exception 'analyse introuvable' using errcode = 'no_data_found';
  end if;
  if a.status <> 'pending' then
    raise exception 'analyse déjà traitée' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) not between 1 and 30 then
    raise exception 'entre 1 et 30 aliments' using errcode = 'invalid_parameter_value';
  end if;

  insert into public.food_entries (user_id, local_date, meal_slot, meal_label, consumed_time,
    food_item_id, recipe_id, quantity, unit, portion_label, grams, name, brand, source_code,
    energy_kcal, protein_g, carbs_g, sugars_g, fat_g, sat_fat_g, fiber_g, salt_g, alcohol_g, micros,
    algorithm_version, source_type, validation_status, photo_analysis_id)
  select uid, e.local_date, e.meal_slot, e.meal_label, e.consumed_time,
    e.food_item_id, e.recipe_id, e.quantity, e.unit, e.portion_label, e.grams, e.name, e.brand,
    e.source_code, e.energy_kcal, e.protein_g, e.carbs_g, e.sugars_g, e.fat_g, e.sat_fat_g,
    e.fiber_g, e.salt_g, e.alcohol_g, coalesce(e.micros, '{}'::jsonb), e.algorithm_version,
    'ai_estimate', 'validated', a.id
  from jsonb_to_recordset(p_entries) as e(
    local_date date, meal_slot text, meal_label text, consumed_time time, food_item_id uuid,
    recipe_id uuid, quantity numeric, unit text, portion_label text, grams numeric, name text,
    brand text, source_code text, energy_kcal numeric, protein_g numeric, carbs_g numeric,
    sugars_g numeric, fat_g numeric, sat_fat_g numeric, fiber_g numeric, salt_g numeric,
    alcohol_g numeric, micros jsonb, algorithm_version text);
  get diagnostics n = row_count;

  update public.meal_photo_analyses
  set status = 'validated', decided_at = now(), entry_count = n
  where id = a.id;
  insert into public.audit_logs (user_id, actor, action, target, metadata)
  values (uid, 'user', 'meal_photo.validated', a.id::text, jsonb_build_object('entries', n));
  return n;
end;
$$;
revoke all on function public.confirm_meal_photo(uuid, jsonb) from public, anon;
grant execute on function public.confirm_meal_photo(uuid, jsonb) to authenticated;

create function public.discard_meal_photo(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  update public.meal_photo_analyses
  set status = 'discarded', decided_at = now()
  where id = p_id and user_id = uid and status = 'pending';
  if not found then
    raise exception 'analyse introuvable ou déjà traitée' using errcode = 'no_data_found';
  end if;
end;
$$;
revoke all on function public.discard_meal_photo(uuid) from public, anon;
grant execute on function public.discard_meal_photo(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Retrait du consentement « photos » : arrêt du traitement et effacement des analyses. Les
-- repas déjà validés restent au journal (ce sont les données de l'utilisateur).
-- -----------------------------------------------------------------------------
create function private.erase_meal_photos_on_withdrawal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.meal_photo_analyses where user_id = new.user_id;
  insert into public.audit_logs (user_id, actor, action, target)
  values (new.user_id, 'system', 'photos.erased', 'consent_withdrawal');
  return null;
end;
$$;
create trigger user_consents_photos_withdrawal after insert on public.user_consents
  for each row when (new.consent_type = 'photos' and not new.granted)
  execute function private.erase_meal_photos_on_withdrawal();

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('meal_photo.recognition', '1.0.0',
   'Reconnaissance d''une photo de repas par le modèle d''IA (sortie structurée : aliments, grammes estimés avec fourchette, confiance, questions), puis correspondance avec la base (aliments personnels, CIQUAL, Open Food Facts pour un produit emballé). Nutriments calculés par le moteur ; rien n''est enregistré sans validation.');
