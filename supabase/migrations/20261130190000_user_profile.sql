-- =============================================================================
-- Tandem — migration 0002 : profil utilisateur (Phase 3, cahier § 4)
--   * informations générales : niveau sportif, poids déclaré (body_measurements)
--   * objectifs multiples priorisés (user_goals)
--   * préférences sportives (par sport + disponibilités et matériel)
--   * préférences alimentaires
--   * contraintes (blessures, allergies, intolérances, contraintes de vie)
--   * paramètres (notifications, début de semaine)
-- Données de santé (art. 9 RGPD : poids, blessures, allergies, intolérances, état médical) :
--   accessibles seulement si le consentement health_data est accordé (RLS),
--   chaque écriture est journalisée sans contenu, et le retrait du consentement les efface.
-- Mêmes conventions que la migration 0001 : RLS partout, user_id = (select auth.uid()).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Énumérations (miroir de packages/domain/src/profile.ts, vérifié par test)
-- -----------------------------------------------------------------------------
create type public.goal_type as enum (
  'fat_loss', 'muscle_gain', 'recomposition', 'maintenance', 'performance',
  'endurance', 'strength', 'mobility', 'recovery'
);
create type public.sport_type as enum (
  'running', 'strength_training', 'tennis', 'cycling', 'swimming',
  'hiking', 'team_sports', 'yoga_mobility', 'other'
);
create type public.sport_level as enum ('beginner', 'intermediate', 'advanced', 'competitive');
create type public.constraint_category as enum (
  'injury', 'medical', 'allergy', 'intolerance', 'schedule', 'other'
);

-- -----------------------------------------------------------------------------
-- Consentement courant : utilisable dans les politiques RLS et par le client.
-- security invoker : ne lit que les consentements visibles par l'appelant (les siens).
-- -----------------------------------------------------------------------------
create function public.has_consent(p_type public.consent_type)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((
    select c.granted from public.user_consents c
    where c.user_id = (select auth.uid()) and c.consent_type = p_type
    order by c.recorded_at desc, c.id desc
    limit 1
  ), false)
$$;
revoke all on function public.has_consent(public.consent_type) from public, anon;
grant execute on function public.has_consent(public.consent_type) to authenticated;

-- -----------------------------------------------------------------------------
-- Événements de domaine émis par les modifications du profil (cahier § 3.2).
-- Niveau instruction : une modification = un événement, sans contenu personnel.
-- -----------------------------------------------------------------------------
create function private.emit_profile_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is not null then
    insert into public.domain_events (user_id, event_type, aggregate_type, aggregate_id, payload)
    values (uid, tg_argv[0], tg_table_name, uid::text, jsonb_build_object('op', lower(tg_op)));
  end if;
  return null;
end;
$$;

-- Journal d'accès sensible : toute écriture de donnée de santé, sans son contenu.
create function private.audit_health_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Ligne générique en jsonb : la fonction sert à plusieurs tables aux colonnes différentes.
  rec jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  meta jsonb := jsonb_build_object('op', lower(tg_op));
  uid uuid := (rec ->> 'user_id')::uuid;
begin
  if tg_table_name = 'user_constraints' then
    if not (rec ->> 'is_health')::boolean then
      return null;
    end if;
    meta := meta || jsonb_build_object('category', rec ->> 'category');
  end if;
  insert into public.audit_logs (user_id, actor, action, target, metadata)
  values (
    uid,
    case when (select auth.uid()) = uid then 'user' else 'system' end,
    'health_data.write',
    tg_table_name,
    meta
  );
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Profil : niveau sportif général
-- -----------------------------------------------------------------------------
alter table public.user_profiles
  add column sport_level public.sport_level;
comment on column public.user_profiles.sport_level is 'Niveau sportif général déclaré.';

-- -----------------------------------------------------------------------------
-- Paramètres : notifications et premier jour de la semaine
-- -----------------------------------------------------------------------------
alter table public.user_preferences
  add column notify_training      boolean not null default true,
  add column notify_nutrition     boolean not null default true,
  add column notify_weekly_review boolean not null default true,
  add column week_starts_on       smallint not null default 1 check (week_starts_on in (1, 7));
comment on column public.user_preferences.week_starts_on is '1 = lundi, 7 = dimanche (ISO).';

-- -----------------------------------------------------------------------------
-- Objectifs multiples, ordonnés par priorité (1 = principal)
-- -----------------------------------------------------------------------------
create table public.user_goals (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_type  public.goal_type not null,
  priority   smallint not null check (priority between 1 and 9),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, goal_type),
  -- Différée : permet de réordonner les objectifs dans une seule transaction.
  constraint user_goals_priority_key unique (user_id, priority) deferrable initially deferred
);
create trigger user_goals_updated_at before update on public.user_goals
  for each row execute function private.set_updated_at();
create trigger user_goals_event after insert or update or delete on public.user_goals
  for each statement execute function private.emit_profile_event('profile.goals_changed');
alter table public.user_goals enable row level security;
revoke all on public.user_goals from anon, authenticated;
grant select, insert, update, delete on public.user_goals to authenticated;
create policy "user_goals: accès du propriétaire"
  on public.user_goals for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Remplace la liste des objectifs par p_goals, dans l'ordre de priorité donné.
create function public.set_user_goals(p_goals public.goal_type[])
returns setof public.user_goals
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'authentification requise' using errcode = 'insufficient_privilege';
  end if;
  p_goals := coalesce(p_goals, '{}');
  if cardinality(p_goals) > 9 then
    raise exception 'au plus 9 objectifs' using errcode = 'invalid_parameter_value';
  end if;
  if cardinality(p_goals) <> (select count(distinct g) from unnest(p_goals) g) then
    raise exception 'objectif en double' using errcode = 'invalid_parameter_value';
  end if;

  delete from public.user_goals where user_id = uid and goal_type <> all (p_goals);
  insert into public.user_goals (user_id, goal_type, priority)
  select uid, t.g, t.i::smallint from unnest(p_goals) with ordinality as t(g, i)
  on conflict (user_id, goal_type) do update set priority = excluded.priority
    where public.user_goals.priority is distinct from excluded.priority;

  return query select * from public.user_goals where user_id = uid order by priority;
end;
$$;
revoke all on function public.set_user_goals(public.goal_type[]) from public, anon;
grant execute on function public.set_user_goals(public.goal_type[]) to authenticated;

-- -----------------------------------------------------------------------------
-- Préférences sportives par sport pratiqué
-- -----------------------------------------------------------------------------
create table public.user_sports (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sport              public.sport_type not null,
  level              public.sport_level,
  sessions_per_week  numeric(3, 1) check (sessions_per_week between 0 and 21),
  usual_duration_min smallint check (usual_duration_min between 5 and 600),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (user_id, sport)
);
create trigger user_sports_updated_at before update on public.user_sports
  for each row execute function private.set_updated_at();
create trigger user_sports_event after insert or update or delete on public.user_sports
  for each statement execute function private.emit_profile_event('profile.sports_changed');
alter table public.user_sports enable row level security;
revoke all on public.user_sports from anon, authenticated;
grant select, insert, update, delete on public.user_sports to authenticated;
create policy "user_sports: accès du propriétaire"
  on public.user_sports for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Préférences d'entraînement générales (1-1) : disponibilités, matériel
-- -----------------------------------------------------------------------------
create table public.user_training_preferences (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  available_days  smallint[] not null default '{}'
                  check (available_days <@ '{1,2,3,4,5,6,7}'::smallint[]),
  preferred_slots text[] not null default '{}'
                  check (preferred_slots <@ array['early_morning', 'morning', 'midday',
                                                  'afternoon', 'evening']),
  equipment       text[] not null default '{}'
                  check (equipment <@ array['none', 'dumbbells', 'barbell', 'kettlebell',
                                            'resistance_bands', 'pull_up_bar', 'bench',
                                            'gym_access', 'treadmill', 'home_trainer',
                                            'pool_access', 'tennis_court', 'heart_rate_monitor']),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
comment on column public.user_training_preferences.available_days is 'Jours ISO : 1 = lundi … 7 = dimanche.';
create trigger user_training_preferences_updated_at before update on public.user_training_preferences
  for each row execute function private.set_updated_at();
create trigger user_training_preferences_event after update on public.user_training_preferences
  for each statement execute function private.emit_profile_event('profile.training_preferences_changed');
alter table public.user_training_preferences enable row level security;
revoke all on public.user_training_preferences from anon, authenticated;
grant select, update on public.user_training_preferences to authenticated;
create policy "user_training_preferences: lecture du propriétaire"
  on public.user_training_preferences for select to authenticated
  using (user_id = (select auth.uid()));
create policy "user_training_preferences: modification du propriétaire"
  on public.user_training_preferences for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Préférences alimentaires (1-1). Les allergies et intolérances, données de santé,
-- vivent dans user_constraints, pas ici.
-- -----------------------------------------------------------------------------
create table public.user_nutrition_preferences (
  user_id          uuid primary key references auth.users (id) on delete cascade,
  diet             text check (diet in ('omnivore', 'flexitarian', 'pescatarian',
                                        'vegetarian', 'vegan')),
  meals_per_day    smallint check (meals_per_day between 1 and 8),
  meal_times       text[] not null default '{}'
                   check (cardinality(meal_times) <= 8
                          and (cardinality(meal_times) = 0
                               or array_to_string(meal_times, ',')
                                  ~ '^([01]\d|2[0-3]):[0-5]\d(,([01]\d|2[0-3]):[0-5]\d)*$')),
  cooking_time_min smallint check (cooking_time_min between 0 and 240),
  budget           text check (budget in ('tight', 'moderate', 'comfortable')),
  habits           text[] not null default '{}'
                   check (habits <@ array['skips_breakfast', 'intermittent_fasting',
                                          'eats_out_often', 'batch_cooking', 'late_dinner',
                                          'snacks_often', 'shift_work']),
  liked_foods      text[] not null default '{}'
                   check (cardinality(liked_foods) <= 50
                          and char_length(array_to_string(liked_foods, '')) <= 2000),
  excluded_foods   text[] not null default '{}'
                   check (cardinality(excluded_foods) <= 50
                          and char_length(array_to_string(excluded_foods, '')) <= 2000),
  nutrition_focus  text[] not null default '{}'
                   check (nutrition_focus <@ array['more_protein', 'more_fiber',
                                                   'less_added_sugar', 'more_vegetables',
                                                   'hydration', 'regular_meals',
                                                   'sport_fueling']),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
comment on column public.user_nutrition_preferences.cooking_time_min is
  'Temps disponible pour cuisiner, par repas principal, en minutes.';
comment on column public.user_nutrition_preferences.excluded_foods is
  'Exclusions par goût ou choix ; les allergies sont dans user_constraints (donnée de santé).';
create trigger user_nutrition_preferences_updated_at before update on public.user_nutrition_preferences
  for each row execute function private.set_updated_at();
create trigger user_nutrition_preferences_event after update on public.user_nutrition_preferences
  for each statement execute function private.emit_profile_event('profile.nutrition_preferences_changed');
alter table public.user_nutrition_preferences enable row level security;
revoke all on public.user_nutrition_preferences from anon, authenticated;
grant select, update on public.user_nutrition_preferences to authenticated;
create policy "user_nutrition_preferences: lecture du propriétaire"
  on public.user_nutrition_preferences for select to authenticated
  using (user_id = (select auth.uid()));
create policy "user_nutrition_preferences: modification du propriétaire"
  on public.user_nutrition_preferences for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Contraintes : blessures, état médical, allergies, intolérances (santé) ;
-- contraintes de vie (non santé). Protection renforcée des catégories de santé.
-- -----------------------------------------------------------------------------
create table public.user_constraints (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category     public.constraint_category not null,
  is_health    boolean generated always as (
                 category in ('injury', 'medical', 'allergy', 'intolerance')
               ) stored,
  label        text not null check (char_length(label) between 1 and 80),
  details      text check (char_length(details) <= 500),
  -- Allergènes réglementaires UE (règlement 1169/2011, annexe II) et intolérances usuelles.
  allergen     text check (allergen in ('gluten', 'crustaceans', 'eggs', 'fish', 'peanuts',
                                        'soy', 'milk', 'tree_nuts', 'celery', 'mustard',
                                        'sesame', 'sulphites', 'lupin', 'molluscs',
                                        'lactose', 'fructose', 'other')),
  body_area    text check (body_area in ('neck', 'shoulder', 'elbow', 'wrist_hand', 'back',
                                         'hip', 'knee', 'ankle_foot', 'thigh', 'calf', 'other')),
  severity     text check (severity in ('mild', 'moderate', 'severe')),
  starts_on    date,
  ends_on      date,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on),
  check (allergen is null or category in ('allergy', 'intolerance')),
  check (body_area is null or category = 'injury')
);
create index user_constraints_user_idx on public.user_constraints (user_id, category);
create trigger user_constraints_updated_at before update on public.user_constraints
  for each row execute function private.set_updated_at();
create trigger user_constraints_event after insert or update or delete on public.user_constraints
  for each statement execute function private.emit_profile_event('profile.constraints_changed');
create trigger user_constraints_audit after insert or update or delete on public.user_constraints
  for each row execute function private.audit_health_write();
alter table public.user_constraints enable row level security;
revoke all on public.user_constraints from anon, authenticated;
grant select, update, delete on public.user_constraints to authenticated;
grant insert (category, label, details, allergen, body_area, severity, starts_on, ends_on, is_active)
  on public.user_constraints to authenticated;
create policy "user_constraints: propriétaire, santé sous consentement"
  on public.user_constraints for all to authenticated
  using (
    user_id = (select auth.uid())
    and (not is_health or (select public.has_consent('health_data')))
  )
  with check (
    user_id = (select auth.uid())
    and (not is_health or (select public.has_consent('health_data')))
  );

-- -----------------------------------------------------------------------------
-- Mesures corporelles : le poids déclaré du profil (le module composition corporelle
-- ajoutera ses colonnes par une migration ultérieure). Donnée de santé.
-- -----------------------------------------------------------------------------
create table public.body_measurements (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  measured_at  timestamptz not null default now(),
  weight_kg    numeric(5, 2) not null check (weight_kg between 20 and 400),
  source_type  public.source_type not null default 'manual',
  data_quality public.data_quality not null default 'declared',
  external_id  text check (char_length(external_id) <= 128),
  created_at   timestamptz not null default now()
);
create index body_measurements_user_idx on public.body_measurements (user_id, measured_at desc);
create trigger body_measurements_event after insert or update or delete on public.body_measurements
  for each statement execute function private.emit_profile_event('body.measurement_changed');
create trigger body_measurements_audit after insert or update or delete on public.body_measurements
  for each row execute function private.audit_health_write();
alter table public.body_measurements enable row level security;
revoke all on public.body_measurements from anon, authenticated;
grant select, delete on public.body_measurements to authenticated;
grant insert (measured_at, weight_kg) on public.body_measurements to authenticated;
create policy "body_measurements: propriétaire sous consentement santé"
  on public.body_measurements for all to authenticated
  using (user_id = (select auth.uid()) and (select public.has_consent('health_data')))
  with check (user_id = (select auth.uid()) and (select public.has_consent('health_data')));

-- -----------------------------------------------------------------------------
-- Retrait du consentement santé : effacement des données de santé (RGPD art. 7.3, 17.1.b)
-- -----------------------------------------------------------------------------
create function private.erase_health_data_on_withdrawal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.user_constraints where user_id = new.user_id and is_health;
  delete from public.body_measurements where user_id = new.user_id;
  insert into public.audit_logs (user_id, actor, action, target)
  values (new.user_id, 'system', 'health_data.erased', 'consent_withdrawal');
  return null;
end;
$$;
create trigger user_consents_health_withdrawal after insert on public.user_consents
  for each row when (new.consent_type = 'health_data' and not new.granted)
  execute function private.erase_health_data_on_withdrawal();

-- -----------------------------------------------------------------------------
-- Création automatique des lignes 1-1 à l'inscription (+ rattrapage des comptes existants)
-- -----------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_profiles (user_id) values (new.id);
  insert into public.user_preferences (user_id) values (new.id);
  insert into public.user_training_preferences (user_id) values (new.id);
  insert into public.user_nutrition_preferences (user_id) values (new.id);
  insert into public.domain_events (user_id, event_type, aggregate_type, aggregate_id)
    values (new.id, 'user.created', 'user', new.id::text);
  return new;
end;
$$;

insert into public.user_training_preferences (user_id)
  select id from auth.users on conflict do nothing;
insert into public.user_nutrition_preferences (user_id)
  select id from auth.users on conflict do nothing;
