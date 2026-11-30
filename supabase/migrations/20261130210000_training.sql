-- =============================================================================
-- Tandem — migration 0003 : suivi sportif (Phase 4, cahier § 5)
--   * activités réalisées multisport (running, musculation, tennis, autres) : saisie manuelle,
--     traçabilité prête pour les imports de la Phase 10 (source, identifiant externe)
--   * bibliothèque d'exercices : référentiel Tandem (user_id null) + exercices personnels
--   * séries de musculation (charge, répétitions, repos, tempo, tours de circuit)
--   * séances prévues (calendrier) : déplacement, annulation, remplacement, séries récurrentes,
--     comparaison prévu / réalisé ; une activité liée marque la séance comme réalisée
--   * fréquence cardiaque et gêne déclarée : données de santé (art. 9 RGPD, Phase 0 § RGPD),
--     isolées dans activity_health, sous consentement health_data, journalisées, effacées au retrait
-- La charge d'entraînement (session-RPE…) et la récupération arrivent en Phase 5.
-- Mêmes conventions que les migrations 0001 et 0002.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Énumérations (miroir de packages/domain/src/training.ts, vérifié par test)
-- -----------------------------------------------------------------------------
create type public.running_session_type as enum (
  'easy', 'repetitions', 'intervals', 'threshold', 'long_run', 'recovery', 'free_run', 'run_walk'
);
create type public.strength_format as enum ('traditional', 'circuit', 'hiit', 'hirt');
create type public.tennis_session_type as enum ('match', 'training', 'technique', 'physical');
create type public.planned_session_status as enum ('planned', 'completed', 'cancelled', 'replaced');

-- -----------------------------------------------------------------------------
-- Bibliothèque d'exercices
-- -----------------------------------------------------------------------------
create table public.exercises (
  id                 uuid primary key default gen_random_uuid(),
  -- null : exercice du référentiel Tandem, visible par tous, non modifiable par le client.
  user_id            uuid default auth.uid() references auth.users (id) on delete cascade,
  slug               text unique check (slug ~ '^[a-z0-9_]{2,64}$'),
  name               text not null check (char_length(name) between 1 and 80),
  muscle_group       text not null
                     check (muscle_group in ('chest', 'back', 'shoulders', 'biceps', 'triceps',
                                             'core', 'glutes', 'quadriceps', 'hamstrings',
                                             'calves', 'full_body')),
  secondary_muscles  text[] not null default '{}'
                     check (secondary_muscles <@ array['chest', 'back', 'shoulders', 'biceps',
                                                       'triceps', 'core', 'glutes', 'quadriceps',
                                                       'hamstrings', 'calves', 'full_body']),
  required_equipment text[] not null default '{}'
                     check (required_equipment <@ array['bodyweight', 'dumbbells', 'barbell',
                                                        'kettlebell', 'resistance_bands',
                                                        'pull_up_bar', 'bench', 'machine',
                                                        'cable', 'box']),
  level              public.sport_level not null default 'beginner',
  measure            text not null default 'reps' check (measure in ('reps', 'time')),
  description        text check (char_length(description) <= 500),
  instructions       text check (char_length(instructions) <= 1500),
  default_sets       smallint check (default_sets between 1 and 20),
  default_reps       smallint check (default_reps between 1 and 100),
  default_rest_s     smallint check (default_rest_s between 0 and 600),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check ((user_id is null) = (slug is not null))
);
comment on table public.exercises is
  'Référentiel Tandem (user_id null, slug) et exercices personnels (user_id).';
create index exercises_user_idx on public.exercises (user_id) where user_id is not null;
create trigger exercises_updated_at before update on public.exercises
  for each row execute function private.set_updated_at();
alter table public.exercises enable row level security;
revoke all on public.exercises from anon, authenticated;
grant select, delete on public.exercises to authenticated;
grant insert (name, muscle_group, secondary_muscles, required_equipment, level, measure,
              description, instructions, default_sets, default_reps, default_rest_s)
  on public.exercises to authenticated;
grant update (name, muscle_group, secondary_muscles, required_equipment, level, measure,
              description, instructions, default_sets, default_reps, default_rest_s)
  on public.exercises to authenticated;
create policy "exercises: lecture du référentiel"
  on public.exercises for select to authenticated
  using (user_id is null);
create policy "exercises: exercices personnels"
  on public.exercises for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Séances prévues (calendrier sportif)
-- -----------------------------------------------------------------------------
create table public.planned_sessions (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sport                public.sport_type not null,
  title                text check (char_length(title) between 1 and 80),
  scheduled_on         date not null,
  start_time           time,
  planned_duration_min smallint check (planned_duration_min between 5 and 600),
  planned_distance_m   numeric(9, 1) check (planned_distance_m > 0 and planned_distance_m <= 1000000),
  target_rpe           smallint check (target_rpe between 1 and 10),
  running_type         public.running_session_type,
  strength_format      public.strength_format,
  tennis_type          public.tennis_session_type,
  -- Séance structurée (étapes running, exercices prescrits) : schéma Zod plannedStructureSchema.
  structure            jsonb not null default '[]'::jsonb
                       check (jsonb_typeof(structure) = 'array'
                              and jsonb_array_length(structure) <= 60
                              and octet_length(structure::text) <= 20000),
  notes                text check (char_length(notes) <= 1000),
  status               public.planned_session_status not null default 'planned',
  replaced_by_id       uuid references public.planned_sessions (id) on delete set null,
  -- Programme récurrent : les occurrences générées ensemble partagent series_id.
  series_id            uuid,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (running_type is null or sport = 'running'),
  check (strength_format is null or sport = 'strength_training'),
  check (tennis_type is null or sport = 'tennis'),
  check (replaced_by_id is null or status = 'replaced'),
  check (replaced_by_id is distinct from id)
);
create index planned_sessions_user_date_idx on public.planned_sessions (user_id, scheduled_on);
create index planned_sessions_series_idx on public.planned_sessions (series_id) where series_id is not null;
create trigger planned_sessions_updated_at before update on public.planned_sessions
  for each row execute function private.set_updated_at();
create trigger planned_sessions_event after insert or update or delete on public.planned_sessions
  for each statement execute function private.emit_profile_event('training.plan_changed');
alter table public.planned_sessions enable row level security;
revoke all on public.planned_sessions from anon, authenticated;
grant select, delete on public.planned_sessions to authenticated;
-- id fourni par le client possible (uuid) : utile pour créer une série récurrente d'un coup.
grant insert (id, sport, title, scheduled_on, start_time, planned_duration_min, planned_distance_m,
              target_rpe, running_type, strength_format, tennis_type, structure, notes, series_id)
  on public.planned_sessions to authenticated;
grant update (sport, title, scheduled_on, start_time, planned_duration_min, planned_distance_m,
              target_rpe, running_type, strength_format, tennis_type, structure, notes, status,
              replaced_by_id, series_id)
  on public.planned_sessions to authenticated;
create policy "planned_sessions: accès du propriétaire"
  on public.planned_sessions for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Activités réalisées
-- -----------------------------------------------------------------------------
create table public.activities (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sport              public.sport_type not null,
  title              text check (char_length(title) between 1 and 80),
  started_at         timestamptz not null,
  timezone           text not null default 'Europe/Paris' check (char_length(timezone) <= 64),
  -- Date locale de la séance (fuseau de l'activité), calculée par déclencheur.
  local_date         date not null,
  duration_s         integer not null check (duration_s between 60 and 86400),
  distance_m         numeric(9, 1) check (distance_m > 0 and distance_m <= 1000000),
  elevation_gain_m   numeric(6, 1) check (elevation_gain_m between 0 and 20000),
  avg_cadence_spm    smallint check (avg_cadence_spm between 60 and 260),
  rpe                smallint check (rpe between 1 and 10),
  fatigue_after      smallint check (fatigue_after between 1 and 5),
  energy_kcal        integer check (energy_kcal between 0 and 20000),
  energy_quality     public.data_quality,
  running_type       public.running_session_type,
  strength_format    public.strength_format,
  tennis_type        public.tennis_session_type,
  notes              text check (char_length(notes) <= 1000),
  planned_session_id uuid unique references public.planned_sessions (id) on delete set null,
  -- Traçabilité (cahier § 3.3) : la saisie manuelle est déclarative.
  source_type        public.source_type not null default 'manual',
  data_quality       public.data_quality not null default 'declared',
  external_id        text check (char_length(external_id) <= 128),
  imported_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (user_id, source_type, external_id),
  check ((energy_kcal is null) = (energy_quality is null)),
  check (running_type is null or sport = 'running'),
  check (strength_format is null or sport = 'strength_training'),
  check (tennis_type is null or sport = 'tennis')
);
comment on column public.activities.rpe is 'Effort perçu de la séance, échelle CR-10 (1 à 10).';
comment on column public.activities.fatigue_after is 'Fatigue ressentie après la séance, 1 à 5.';
create index activities_user_started_idx on public.activities (user_id, started_at desc);
create index activities_user_date_idx on public.activities (user_id, local_date);

-- Date locale + cohérence des références (une séance prévue ne se lie qu'à son propriétaire).
-- security invoker : les sous-requêtes ne voient que les lignes autorisées par la RLS.
create function private.prepare_activity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.local_date := (new.started_at at time zone new.timezone)::date;
  if new.planned_session_id is not null and not exists (
    select 1 from public.planned_sessions p
    where p.id = new.planned_session_id and p.user_id = new.user_id
  ) then
    raise exception 'séance prévue introuvable' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;
create trigger activities_prepare before insert or update on public.activities
  for each row execute function private.prepare_activity();
create trigger activities_updated_at before update on public.activities
  for each row execute function private.set_updated_at();

-- Une activité liée marque la séance prévue comme réalisée ; la délier la remet au planning.
create function private.sync_planned_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') and old.planned_session_id is not null
     and (tg_op = 'DELETE' or new.planned_session_id is distinct from old.planned_session_id) then
    update public.planned_sessions set status = 'planned'
    where id = old.planned_session_id and status = 'completed';
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.planned_session_id is not null then
    update public.planned_sessions set status = 'completed', replaced_by_id = null
    where id = new.planned_session_id and status <> 'completed';
  end if;
  return null;
end;
$$;
create trigger activities_sync_planned after insert or update of planned_session_id or delete
  on public.activities for each row execute function private.sync_planned_status();
create trigger activities_event after insert or update or delete on public.activities
  for each statement execute function private.emit_profile_event('training.activity_changed');

alter table public.activities enable row level security;
revoke all on public.activities from anon, authenticated;
grant select, delete on public.activities to authenticated;
-- source_type, data_quality, external_id, imported_at : réservés aux imports serveur (Phase 10).
grant insert (sport, title, started_at, timezone, duration_s, distance_m, elevation_gain_m,
              avg_cadence_spm, rpe, fatigue_after, energy_kcal, energy_quality, running_type,
              strength_format, tennis_type, notes, planned_session_id)
  on public.activities to authenticated;
grant update (sport, title, started_at, timezone, duration_s, distance_m, elevation_gain_m,
              avg_cadence_spm, rpe, fatigue_after, energy_kcal, energy_quality, running_type,
              strength_format, tennis_type, notes, planned_session_id)
  on public.activities to authenticated;
create policy "activities: accès du propriétaire"
  on public.activities for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Séries de musculation et de renforcement
-- -----------------------------------------------------------------------------
create table public.exercise_sets (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  activity_id uuid not null references public.activities (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete restrict,
  position    smallint not null check (position between 1 and 50),
  set_number  smallint not null check (set_number between 1 and 50),
  reps        smallint check (reps between 0 and 1000),
  load_kg     numeric(5, 1) check (load_kg between 0 and 1000),
  duration_s  integer check (duration_s between 1 and 7200),
  rest_s      smallint check (rest_s between 0 and 3600),
  tempo       text check (tempo ~ '^[0-9X]{4}$'),
  is_warmup   boolean not null default false,
  round       smallint check (round between 1 and 50),
  created_at  timestamptz not null default now(),
  unique (activity_id, position, set_number),
  check (reps is not null or duration_s is not null)
);
comment on column public.exercise_sets.position is 'Rang de l''exercice dans la séance.';
comment on column public.exercise_sets.tempo is 'Tempo excentrique-pause-concentrique-pause, ex. 3010 ; X = explosif.';
comment on column public.exercise_sets.round is 'Tour de circuit (formats circuit, HIIT, HIRT).';
create index exercise_sets_activity_idx on public.exercise_sets (activity_id);
create index exercise_sets_progress_idx on public.exercise_sets (user_id, exercise_id);

create function private.check_exercise_set_refs()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.activities a
    where a.id = new.activity_id and a.user_id = new.user_id and a.sport = 'strength_training'
  ) then
    raise exception 'séance de musculation introuvable' using errcode = 'foreign_key_violation';
  end if;
  if not exists (
    select 1 from public.exercises e
    where e.id = new.exercise_id and (e.user_id is null or e.user_id = new.user_id)
  ) then
    raise exception 'exercice introuvable' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;
create trigger exercise_sets_refs before insert or update on public.exercise_sets
  for each row execute function private.check_exercise_set_refs();
alter table public.exercise_sets enable row level security;
revoke all on public.exercise_sets from anon, authenticated;
grant select, delete on public.exercise_sets to authenticated;
grant insert (activity_id, exercise_id, position, set_number, reps, load_kg, duration_s, rest_s,
              tempo, is_warmup, round)
  on public.exercise_sets to authenticated;
create policy "exercise_sets: accès du propriétaire"
  on public.exercise_sets for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Données de santé d'une activité : fréquence cardiaque, gêne ou douleur déclarée.
-- Accès sous consentement health_data (RLS), écritures journalisées sans contenu.
-- -----------------------------------------------------------------------------
create table public.activity_health (
  activity_id       uuid primary key references public.activities (id) on delete cascade,
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  avg_hr            smallint check (avg_hr between 30 and 240),
  max_hr            smallint check (max_hr between 30 and 240),
  discomfort_area   text check (discomfort_area in ('neck', 'shoulder', 'elbow', 'wrist_hand',
                                                    'back', 'hip', 'knee', 'ankle_foot', 'thigh',
                                                    'calf', 'other')),
  discomfort_level  smallint check (discomfort_level between 1 and 10),
  discomfort_note   text check (char_length(discomfort_note) <= 280),
  source_type       public.source_type not null default 'manual',
  data_quality      public.data_quality not null default 'declared',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (max_hr is null or avg_hr is null or max_hr >= avg_hr),
  check (discomfort_level is null or discomfort_area is not null),
  check (num_nonnulls(avg_hr, max_hr, discomfort_area) > 0)
);
create trigger activity_health_updated_at before update on public.activity_health
  for each row execute function private.set_updated_at();

create function private.check_activity_health_ref()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.activities a where a.id = new.activity_id and a.user_id = new.user_id
  ) then
    raise exception 'activité introuvable' using errcode = 'foreign_key_violation';
  end if;
  return new;
end;
$$;
create trigger activity_health_ref before insert or update on public.activity_health
  for each row execute function private.check_activity_health_ref();
create trigger activity_health_audit after insert or update or delete on public.activity_health
  for each row execute function private.audit_health_write();
alter table public.activity_health enable row level security;
revoke all on public.activity_health from anon, authenticated;
grant select, delete on public.activity_health to authenticated;
grant insert (activity_id, avg_hr, max_hr, discomfort_area, discomfort_level, discomfort_note)
  on public.activity_health to authenticated;
grant update (avg_hr, max_hr, discomfort_area, discomfort_level, discomfort_note)
  on public.activity_health to authenticated;
create policy "activity_health: propriétaire sous consentement santé"
  on public.activity_health for all to authenticated
  using (user_id = (select auth.uid()) and (select public.has_consent('health_data')))
  with check (user_id = (select auth.uid()) and (select public.has_consent('health_data')));

-- Retrait du consentement santé : efface aussi les données de santé des activités.
create or replace function private.erase_health_data_on_withdrawal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.user_constraints where user_id = new.user_id and is_health;
  delete from public.body_measurements where user_id = new.user_id;
  delete from public.activity_health where user_id = new.user_id;
  insert into public.audit_logs (user_id, actor, action, target)
  values (new.user_id, 'system', 'health_data.erased', 'consent_withdrawal');
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Enregistrement atomique d'une activité, de ses séries et de ses données de santé.
-- security invoker : RLS et droits par colonne s'appliquent comme pour un appel direct.
-- p_sets remplace toutes les séries ; p_health null efface les données de santé de l'activité.
-- -----------------------------------------------------------------------------
create function public.save_activity(
  p_activity jsonb,
  p_sets jsonb default '[]'::jsonb,
  p_health jsonb default null,
  p_id uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  a public.activities;
  h public.activity_health;
  v_id uuid;
begin
  if uid is null then
    raise exception 'authentification requise' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(p_activity) <> 'object' then
    raise exception 'activité attendue' using errcode = 'invalid_parameter_value';
  end if;
  p_sets := coalesce(p_sets, '[]'::jsonb);
  if jsonb_typeof(p_sets) <> 'array' or jsonb_array_length(p_sets) > 300 then
    raise exception 'séries invalides' using errcode = 'invalid_parameter_value';
  end if;

  a := jsonb_populate_record(null::public.activities, p_activity);
  if jsonb_array_length(p_sets) > 0 and a.sport <> 'strength_training' then
    raise exception 'séries réservées à la musculation' using errcode = 'invalid_parameter_value';
  end if;

  if p_id is null then
    insert into public.activities (sport, title, started_at, timezone, duration_s, distance_m,
      elevation_gain_m, avg_cadence_spm, rpe, fatigue_after, energy_kcal, energy_quality,
      running_type, strength_format, tennis_type, notes, planned_session_id)
    values (a.sport, a.title, a.started_at, coalesce(a.timezone, 'Europe/Paris'), a.duration_s,
      a.distance_m, a.elevation_gain_m, a.avg_cadence_spm, a.rpe, a.fatigue_after, a.energy_kcal,
      a.energy_quality, a.running_type, a.strength_format, a.tennis_type, a.notes,
      a.planned_session_id)
    returning id into v_id;
  else
    update public.activities set
      sport = a.sport, title = a.title, started_at = a.started_at,
      timezone = coalesce(a.timezone, 'Europe/Paris'), duration_s = a.duration_s,
      distance_m = a.distance_m, elevation_gain_m = a.elevation_gain_m,
      avg_cadence_spm = a.avg_cadence_spm, rpe = a.rpe, fatigue_after = a.fatigue_after,
      energy_kcal = a.energy_kcal, energy_quality = a.energy_quality,
      running_type = a.running_type, strength_format = a.strength_format,
      tennis_type = a.tennis_type, notes = a.notes, planned_session_id = a.planned_session_id
    where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'activité introuvable' using errcode = 'no_data_found';
    end if;
    delete from public.exercise_sets where activity_id = v_id;
  end if;

  insert into public.exercise_sets (activity_id, exercise_id, position, set_number, reps,
    load_kg, duration_s, rest_s, tempo, is_warmup, round)
  select v_id, s.exercise_id, s.position, s.set_number, s.reps, s.load_kg, s.duration_s,
    s.rest_s, s.tempo, coalesce(s.is_warmup, false), s.round
  from jsonb_populate_recordset(null::public.exercise_sets, p_sets) s;

  if p_health is null or jsonb_typeof(p_health) = 'null' then
    -- Sans consentement, la RLS masque la ligne : rien n'est effacé ni révélé.
    delete from public.activity_health where activity_id = v_id;
  else
    h := jsonb_populate_record(null::public.activity_health, p_health);
    insert into public.activity_health (activity_id, avg_hr, max_hr, discomfort_area,
      discomfort_level, discomfort_note)
    values (v_id, h.avg_hr, h.max_hr, h.discomfort_area, h.discomfort_level, h.discomfort_note)
    on conflict (activity_id) do update set
      avg_hr = excluded.avg_hr, max_hr = excluded.max_hr,
      discomfort_area = excluded.discomfort_area, discomfort_level = excluded.discomfort_level,
      discomfort_note = excluded.discomfort_note;
  end if;

  return v_id;
end;
$$;
revoke all on function public.save_activity(jsonb, jsonb, jsonb, uuid) from public, anon;
grant execute on function public.save_activity(jsonb, jsonb, jsonb, uuid) to authenticated;

-- Remplacement d'une séance prévue par une nouvelle, en une transaction.
create function public.replace_planned_session(p_id uuid, p_session jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  s public.planned_sessions;
  v_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'authentification requise' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.planned_sessions where id = p_id and status = 'planned') then
    raise exception 'séance prévue introuvable' using errcode = 'no_data_found';
  end if;
  s := jsonb_populate_record(null::public.planned_sessions, p_session);
  insert into public.planned_sessions (sport, title, scheduled_on, start_time,
    planned_duration_min, planned_distance_m, target_rpe, running_type, strength_format,
    tennis_type, structure, notes)
  values (s.sport, s.title, s.scheduled_on, s.start_time, s.planned_duration_min,
    s.planned_distance_m, s.target_rpe, s.running_type, s.strength_format, s.tennis_type,
    coalesce(s.structure, '[]'::jsonb), s.notes)
  returning id into v_id;
  update public.planned_sessions set status = 'replaced', replaced_by_id = v_id where id = p_id;
  return v_id;
end;
$$;
revoke all on function public.replace_planned_session(uuid, jsonb) from public, anon;
grant execute on function public.replace_planned_session(uuid, jsonb) to authenticated;

-- -----------------------------------------------------------------------------
-- Versions d'algorithmes livrées par cette phase (miroir de ALGORITHMS, training-engine)
-- -----------------------------------------------------------------------------
insert into public.algorithm_versions (algorithm_id, version, description) values
  ('training.running_metrics', '1.0.0',
   'Allure (s/km) et vitesse moyenne (km/h) à partir de la distance et de la durée.'),
  ('training.hr_zones', '1.0.0',
   'Cinq zones en pourcentage de la FC max (50-60, 60-70, 70-80, 80-90, 90-100 %) ; FC max estimée par Tanaka (208 - 0,7 x âge) si non mesurée.'),
  ('training.strength_volume', '1.0.0',
   'Volume = somme répétitions x charge des séries de travail (échauffement exclu).'),
  ('training.estimated_one_rep_max', '1.0.0',
   'Estimation du 1RM par Epley (charge x (1 + répétitions / 30)), séries de 1 à 12 répétitions.'),
  ('training.personal_records', '1.0.0',
   'Records running par distance de référence (tolérance +3 %), plus longue sortie, records de charge et 1RM estimé par exercice.'),
  ('training.plan_adherence', '1.0.0',
   'Comparaison prévu / réalisé par période : séances prévues, réalisées, annulées, non planifiées, durées.')
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- Référentiel d'exercices Tandem (textes originaux)
-- -----------------------------------------------------------------------------
insert into public.exercises (user_id, slug, name, muscle_group, secondary_muscles,
  required_equipment, level, measure, description, instructions,
  default_sets, default_reps, default_rest_s) values
  (null, 'push_up', 'Pompes', 'chest', '{triceps,shoulders,core}', '{bodyweight}', 'beginner', 'reps',
   'Poussée horizontale au poids du corps.',
   'Mains un peu plus larges que les épaules, corps gainé de la tête aux talons. Descends la poitrine près du sol, coudes à environ 45°, puis repousse le sol. Version facilitée : genoux au sol ou mains surélevées.',
   3, 12, 60),
  (null, 'bench_press', 'Développé couché', 'chest', '{triceps,shoulders}', '{barbell,bench}', 'intermediate', 'reps',
   'Poussée horizontale à la barre, allongé sur un banc.',
   'Omoplates serrées, pieds ancrés au sol. Descends la barre sous la ligne des pectoraux en contrôlant, puis pousse jusqu''aux bras tendus sans décoller les fesses. Avec une charge lourde, travaille avec un partenaire.',
   4, 8, 120),
  (null, 'dumbbell_bench_press', 'Développé couché haltères', 'chest', '{triceps,shoulders}', '{dumbbells,bench}', 'beginner', 'reps',
   'Poussée horizontale avec deux haltères, amplitude plus libre qu''à la barre.',
   'Haltères au-dessus de la poitrine, paumes vers les pieds. Descends en ouvrant légèrement les coudes jusqu''à sentir l''étirement des pectoraux, puis remonte en rapprochant les haltères.',
   3, 10, 90),
  (null, 'incline_dumbbell_press', 'Développé incliné haltères', 'chest', '{shoulders,triceps}', '{dumbbells,bench}', 'intermediate', 'reps',
   'Variante inclinée qui sollicite le haut des pectoraux.',
   'Banc incliné à 30-45°. Même exécution que le développé couché haltères, en gardant les omoplates serrées contre le dossier.',
   3, 10, 90),
  (null, 'dips', 'Dips', 'triceps', '{chest,shoulders}', '{bodyweight}', 'intermediate', 'reps',
   'Poussée verticale entre deux barres parallèles ou sur un banc.',
   'Bras tendus, épaules basses. Descends en fléchissant les coudes jusqu''à environ 90°, buste légèrement penché, puis remonte. Évite de descendre plus bas si l''épaule tire.',
   3, 10, 90),
  (null, 'pull_up', 'Tractions', 'back', '{biceps,core}', '{pull_up_bar}', 'intermediate', 'reps',
   'Tirage vertical au poids du corps.',
   'Suspendu bras tendus, prise un peu plus large que les épaules. Tire les coudes vers les hanches jusqu''à passer le menton au-dessus de la barre, puis redescends sous contrôle. Version facilitée : élastique ou phase négative seule.',
   4, 6, 120),
  (null, 'inverted_row', 'Rowing inversé', 'back', '{biceps,core}', '{bodyweight}', 'beginner', 'reps',
   'Tirage horizontal sous une barre basse ou une table solide.',
   'Corps gainé, talons au sol. Tire la poitrine vers la barre en serrant les omoplates, puis redescends bras tendus. Plus le corps est horizontal, plus c''est difficile.',
   3, 10, 60),
  (null, 'dumbbell_row', 'Rowing haltère un bras', 'back', '{biceps}', '{dumbbells,bench}', 'beginner', 'reps',
   'Tirage horizontal unilatéral en appui sur un banc.',
   'Une main et un genou sur le banc, dos plat. Tire l''haltère vers la hanche en gardant le coude près du corps, marque un temps en haut, redescends lentement.',
   3, 10, 60),
  (null, 'barbell_row', 'Rowing barre', 'back', '{biceps,hamstrings,core}', '{barbell}', 'intermediate', 'reps',
   'Tirage horizontal buste penché.',
   'Buste penché à 45° environ, dos neutre, genoux fléchis. Tire la barre vers le nombril puis redescends bras tendus sans arrondir le dos.',
   4, 8, 90),
  (null, 'lat_pulldown', 'Tirage vertical poulie', 'back', '{biceps}', '{cable}', 'beginner', 'reps',
   'Tirage vertical guidé, alternative aux tractions.',
   'Assis, cuisses calées. Tire la barre vers le haut de la poitrine en abaissant les épaules, puis laisse remonter sans relâcher la tension.',
   3, 10, 90),
  (null, 'overhead_press', 'Développé militaire', 'shoulders', '{triceps,core}', '{barbell}', 'intermediate', 'reps',
   'Poussée verticale debout à la barre.',
   'Debout, fessiers et abdos serrés. Pousse la barre au-dessus de la tête en passant près du visage, finis bras tendus, tête légèrement avancée, puis redescends aux clavicules.',
   4, 6, 120),
  (null, 'dumbbell_shoulder_press', 'Développé épaules haltères', 'shoulders', '{triceps}', '{dumbbells}', 'beginner', 'reps',
   'Poussée verticale avec haltères, assis ou debout.',
   'Haltères à hauteur des épaules, paumes vers l''avant. Pousse vers le haut sans cambrer, puis redescends jusqu''aux oreilles.',
   3, 10, 90),
  (null, 'lateral_raise', 'Élévations latérales', 'shoulders', '{}', '{dumbbells}', 'beginner', 'reps',
   'Isolation du deltoïde moyen.',
   'Bras presque tendus le long du corps. Monte les haltères sur les côtés jusqu''à l''horizontale, coudes légèrement fléchis, puis redescends lentement. Charge légère, sans élan.',
   3, 15, 60),
  (null, 'face_pull', 'Face pull', 'shoulders', '{back}', '{cable}', 'beginner', 'reps',
   'Tirage vers le visage pour l''arrière d''épaule et la posture.',
   'Corde à hauteur du visage. Tire vers le front en écartant les mains et en tournant les poings vers l''arrière, marque un temps, puis relâche sous contrôle. Peut se faire avec un élastique.',
   3, 15, 60),
  (null, 'biceps_curl', 'Curl biceps haltères', 'biceps', '{}', '{dumbbells}', 'beginner', 'reps',
   'Flexion du coude avec haltères.',
   'Coudes fixes le long du corps. Monte les haltères en tournant les paumes vers le haut, puis redescends complètement sans balancer le buste.',
   3, 12, 60),
  (null, 'triceps_extension', 'Extension triceps', 'triceps', '{}', '{dumbbells}', 'beginner', 'reps',
   'Extension du coude au-dessus de la tête.',
   'Un haltère tenu à deux mains au-dessus de la tête. Fléchis les coudes pour descendre l''haltère derrière la nuque, coudes pointés vers le haut, puis tends les bras.',
   3, 12, 60),
  (null, 'back_squat', 'Squat barre', 'quadriceps', '{glutes,hamstrings,core}', '{barbell}', 'intermediate', 'reps',
   'Flexion des jambes avec la barre sur le haut du dos.',
   'Pieds largeur d''épaules, pointes légèrement ouvertes. Descends en poussant les hanches vers l''arrière et les genoux dans l''axe des pieds, dos neutre, puis remonte en poussant le sol. Profondeur selon ta mobilité.',
   4, 6, 150),
  (null, 'goblet_squat', 'Squat goblet', 'quadriceps', '{glutes,core}', '{kettlebell}', 'beginner', 'reps',
   'Squat avec une charge tenue contre la poitrine, idéal pour apprendre le mouvement.',
   'Kettlebell ou haltère contre le sternum, coudes vers le bas. Descends entre les genoux en gardant le buste droit, puis remonte.',
   3, 12, 90),
  (null, 'bodyweight_squat', 'Squat au poids du corps', 'quadriceps', '{glutes}', '{bodyweight}', 'beginner', 'reps',
   'Squat sans charge, échauffement ou renforcement.',
   'Bras devant toi pour l''équilibre, talons au sol. Descends aussi bas que tu peux en gardant le dos neutre, puis remonte.',
   3, 20, 45),
  (null, 'lunge', 'Fentes avant', 'quadriceps', '{glutes,hamstrings}', '{bodyweight}', 'beginner', 'reps',
   'Travail unilatéral des jambes et de l''équilibre.',
   'Grand pas en avant, descends le genou arrière près du sol, buste droit, genou avant au-dessus de la cheville. Repousse pour revenir. Les répétitions se comptent par jambe.',
   3, 10, 60),
  (null, 'bulgarian_split_squat', 'Squat bulgare', 'quadriceps', '{glutes}', '{dumbbells,bench}', 'intermediate', 'reps',
   'Fente avec le pied arrière surélevé.',
   'Pied arrière posé sur un banc. Descends verticalement jusqu''à ce que la cuisse avant soit presque parallèle au sol, puis remonte. Haltères facultatifs.',
   3, 8, 90),
  (null, 'step_up', 'Montées sur banc', 'quadriceps', '{glutes}', '{box}', 'beginner', 'reps',
   'Montée unilatérale sur une box ou une marche stable.',
   'Pose tout le pied sur la box, monte en poussant sur la jambe d''appui sans t''aider de l''autre, redescends sous contrôle.',
   3, 10, 60),
  (null, 'deadlift', 'Soulevé de terre', 'hamstrings', '{glutes,back,core}', '{barbell}', 'advanced', 'reps',
   'Extension de hanche en soulevant la barre depuis le sol.',
   'Barre au-dessus du milieu du pied, dos neutre, épaules au-dessus de la barre. Pousse le sol avec les jambes puis ouvre les hanches, barre près du corps. Redescends en inversant le mouvement. Technique avant la charge.',
   3, 5, 180),
  (null, 'romanian_deadlift', 'Soulevé de terre roumain', 'hamstrings', '{glutes,back}', '{dumbbells}', 'intermediate', 'reps',
   'Charnière de hanche jambes quasi tendues.',
   'Genoux légèrement fléchis, pousse les hanches vers l''arrière en glissant les haltères le long des cuisses jusqu''à sentir l''étirement des ischios, dos neutre, puis remonte en serrant les fessiers.',
   3, 10, 90),
  (null, 'hip_thrust', 'Hip thrust', 'glutes', '{hamstrings}', '{barbell,bench}', 'intermediate', 'reps',
   'Extension de hanche, haut du dos en appui sur un banc.',
   'Haut du dos sur le banc, barre au pli de la hanche. Monte le bassin jusqu''à l''alignement épaules-genoux en serrant les fessiers, menton rentré, puis redescends.',
   3, 10, 90),
  (null, 'glute_bridge', 'Pont fessier', 'glutes', '{hamstrings,core}', '{bodyweight}', 'beginner', 'reps',
   'Extension de hanche allongé au sol.',
   'Allongé sur le dos, pieds à plat. Monte le bassin en serrant les fessiers sans cambrer, tiens une seconde, redescends.',
   3, 15, 45),
  (null, 'kettlebell_swing', 'Swing kettlebell', 'glutes', '{hamstrings,back,core}', '{kettlebell}', 'intermediate', 'reps',
   'Mouvement balistique de hanche, très utilisé en HIIT et HIRT.',
   'Kettlebell entre les jambes, dos neutre. Projette les hanches vers l''avant pour faire monter la kettlebell à hauteur de poitrine, les bras ne font que guider. Laisse redescendre en reculant les hanches.',
   4, 15, 60),
  (null, 'standing_calf_raise', 'Mollets debout', 'calves', '{}', '{bodyweight}', 'beginner', 'reps',
   'Extension de cheville, utile au coureur.',
   'Sur le bord d''une marche, talons dans le vide. Monte sur la pointe des pieds, tiens une seconde, redescends sous le niveau de la marche. Version unilatérale pour progresser.',
   3, 15, 45),
  (null, 'plank', 'Gainage ventral', 'core', '{shoulders}', '{bodyweight}', 'beginner', 'time',
   'Gainage isométrique sur les avant-bras.',
   'Avant-bras au sol, coudes sous les épaules, corps aligné. Serre abdos et fessiers, respire normalement. Arrête quand le bassin s''affaisse.',
   3, null, 45),
  (null, 'side_plank', 'Gainage latéral', 'core', '{shoulders,glutes}', '{bodyweight}', 'beginner', 'time',
   'Gainage isométrique sur le côté.',
   'Appui sur un avant-bras, pieds empilés, bassin haut et aligné. Tiens le temps prévu puis change de côté.',
   3, null, 45),
  (null, 'dead_bug', 'Dead bug', 'core', '{}', '{bodyweight}', 'beginner', 'reps',
   'Stabilité du tronc avec mouvements opposés des membres.',
   'Allongé sur le dos, bras vers le plafond, genoux à 90°. Allonge lentement un bras et la jambe opposée sans décoller le bas du dos, reviens, alterne.',
   3, 10, 45),
  (null, 'hanging_knee_raise', 'Relevés de genoux suspendu', 'core', '{}', '{pull_up_bar}', 'intermediate', 'reps',
   'Flexion de hanche suspendu à une barre.',
   'Suspendu bras tendus, monte les genoux vers la poitrine en enroulant le bassin, sans balancer, puis redescends sous contrôle.',
   3, 10, 60),
  (null, 'russian_twist', 'Rotations russes', 'core', '{}', '{bodyweight}', 'beginner', 'reps',
   'Rotation du buste assis, pieds levés ou au sol.',
   'Assis, buste incliné vers l''arrière, dos droit. Tourne les épaules d''un côté puis de l''autre ; une rotation complète compte pour une répétition.',
   3, 20, 45),
  (null, 'pallof_press', 'Pallof press', 'core', '{shoulders}', '{resistance_bands}', 'beginner', 'reps',
   'Anti-rotation avec élastique ou poulie, utile au tennis.',
   'De profil par rapport à l''ancrage, mains contre la poitrine. Pousse les mains devant toi sans laisser le buste tourner, reviens. Change de côté.',
   3, 12, 45),
  (null, 'band_external_rotation', 'Rotation externe à l''élastique', 'shoulders', '{}', '{resistance_bands}', 'beginner', 'reps',
   'Renforcement de la coiffe des rotateurs, prévention pour le tennis.',
   'Coude collé au corps et fléchi à 90°. Écarte l''avant-bras vers l''extérieur contre l''élastique, sans décoller le coude, puis reviens lentement.',
   3, 15, 45),
  (null, 'burpee', 'Burpees', 'full_body', '{chest,quadriceps,core}', '{bodyweight}', 'intermediate', 'reps',
   'Enchaînement squat, planche, pompe facultative et saut.',
   'Pose les mains au sol, saute en planche, reviens pieds près des mains puis saute bras tendus vers le haut. Garde un rythme régulier plutôt que maximal.',
   4, 10, 60),
  (null, 'mountain_climber', 'Mountain climbers', 'full_body', '{core,shoulders}', '{bodyweight}', 'beginner', 'time',
   'Montées de genoux rapides en position de planche.',
   'En planche bras tendus, ramène alternativement les genoux vers la poitrine à un rythme soutenu sans lever les fesses.',
   4, null, 30),
  (null, 'jump_squat', 'Squats sautés', 'quadriceps', '{glutes,calves}', '{bodyweight}', 'intermediate', 'reps',
   'Squat explosif pour la puissance, utile au tennis et au running.',
   'Descends en squat puis saute le plus haut possible, réceptionne-toi en douceur genoux fléchis et enchaîne.',
   3, 10, 60),
  (null, 'lateral_lunge', 'Fentes latérales', 'quadriceps', '{glutes}', '{bodyweight}', 'beginner', 'reps',
   'Fente sur le côté pour les déplacements latéraux.',
   'Grand pas sur le côté, fléchis la jambe d''appui en gardant l''autre tendue, hanches vers l''arrière, puis repousse pour revenir. Répétitions par côté.',
   3, 10, 60),
  (null, 'farmer_carry', 'Marche du fermier', 'full_body', '{core,back}', '{dumbbells}', 'beginner', 'time',
   'Marche avec une charge lourde dans chaque main.',
   'Haltères ou kettlebells le long du corps, épaules basses, buste droit. Marche à pas courts et réguliers pendant le temps prévu.',
   3, null, 60);
