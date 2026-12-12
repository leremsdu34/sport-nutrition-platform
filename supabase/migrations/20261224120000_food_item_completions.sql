-- Compléter un aliment du référentiel (CIQUAL) dont une valeur manque (demande de Remi du 12/12/2026).
-- Le référentiel est en lecture seule : la valeur ajoutée par l'utilisateur est gardée ici, pour
-- lui seul, et l'appli la fusionne à l'aliment partout où il apparaît (recherche, récents, plan).
-- Seules les valeurs inconnues du référentiel peuvent être complétées : une valeur mesurée ne
-- se remplace pas. Les aliments personnels (créés, scannés, estimés) se modifient directement.
create table public.food_item_completions (
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  food_item_id uuid not null references public.food_items (id) on delete cascade,
  energy_kcal  numeric(5, 1) check (energy_kcal between 0 and 950),
  protein_g    numeric(6, 3) check (protein_g between 0 and 100),
  carbs_g      numeric(6, 3) check (carbs_g between 0 and 100),
  sugars_g     numeric(6, 3) check (sugars_g between 0 and 100),
  fat_g        numeric(6, 3) check (fat_g between 0 and 100),
  sat_fat_g    numeric(6, 3) check (sat_fat_g between 0 and 100),
  fiber_g      numeric(6, 3) check (fiber_g between 0 and 100),
  salt_g       numeric(6, 3) check (salt_g between 0 and 100),
  alcohol_g    numeric(6, 3) check (alcohol_g between 0 and 100),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (user_id, food_item_id)
);
comment on table public.food_item_completions is
  'Valeurs manquantes d''un aliment du référentiel, complétées par l''utilisateur (pour 100 g ou 100 ml).';

create function private.check_food_item_completion()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  f public.food_items;
begin
  select * into f from public.food_items where id = new.food_item_id;
  if not found or f.owner_user_id is not null then
    raise exception 'aliment du référentiel introuvable' using errcode = 'foreign_key_violation';
  end if;
  if (f.energy_kcal is not null and new.energy_kcal is not null)
     or (f.protein_g is not null and new.protein_g is not null)
     or (f.carbs_g is not null and new.carbs_g is not null)
     or (f.sugars_g is not null and new.sugars_g is not null)
     or (f.fat_g is not null and new.fat_g is not null)
     or (f.sat_fat_g is not null and new.sat_fat_g is not null)
     or (f.fiber_g is not null and new.fiber_g is not null)
     or (f.salt_g is not null and new.salt_g is not null)
     or (f.alcohol_g is not null and new.alcohol_g is not null) then
    raise exception 'valeur déjà connue dans le référentiel' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger food_item_completions_check before insert or update on public.food_item_completions
  for each row execute function private.check_food_item_completion();
create trigger food_item_completions_updated_at before update on public.food_item_completions
  for each row execute function private.set_updated_at();

alter table public.food_item_completions enable row level security;
revoke all on public.food_item_completions from anon, authenticated;
grant select, delete on public.food_item_completions to authenticated;
grant insert (food_item_id, energy_kcal, protein_g, carbs_g, sugars_g, fat_g, sat_fat_g, fiber_g, salt_g,
              alcohol_g)
  on public.food_item_completions to authenticated;
-- food_item_id aussi en mise à jour : l'upsert de PostgREST réécrit toutes les colonnes envoyées.
grant update (food_item_id, energy_kcal, protein_g, carbs_g, sugars_g, fat_g, sat_fat_g, fiber_g, salt_g,
              alcohol_g)
  on public.food_item_completions to authenticated;
create policy "food_item_completions: accès du propriétaire"
  on public.food_item_completions for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
