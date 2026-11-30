-- =============================================================================
-- Tandem — migration : intégrations santé (cahier § 13, Phase 0 § 10)
--   * Android Health Connect, Apple Santé (HealthKit) et fichiers FIT / TCX ; les montres
--     (Garmin, Polar, Coros…) écrivent dans Health Connect ou Apple Santé, et leurs fichiers
--     d'activité s'importent directement. Pas d'API Garmin ni Strava (reportées).
--   * Traçabilité de chaque import : lot (import_batches), lien activité ↔ séance source
--     (activity_imports : source, identifiant externe, origine, résolution du doublon)
--   * Sommeil mesuré (sleep_records), donnée de santé sous consentement
--   * Une seule voie d'écriture pour les imports : la RPC import_health_data, qui pose la
--     provenance (source, qualité « mesurée », identifiant externe, date d'import) ; le client
--     ne peut jamais déclarer lui-même une mesure
--   * Suppression des données d'une source (delete_imported_data), avec restauration des
--     séances manuelles qu'un import avait complétées
-- La détection des doublons et la priorité des sources sont calculées par
-- @tandem/integrations (fonctions pures, testées) ; le plan est confirmé par l'utilisateur,
-- puis la RPC vérifie l'appartenance des cibles et l'idempotence.
-- Mêmes conventions que les migrations précédentes.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Sources de l'utilisateur : état de connexion et dernière synchronisation
-- -----------------------------------------------------------------------------
alter table public.data_sources
  add column granted_scopes text[] not null default '{}'
    check (cardinality(granted_scopes) <= 40),
  add column last_synced_at timestamptz;
comment on column public.data_sources.granted_scopes is
  'Autorisations accordées sur l''appareil (ex. types Health Connect), pour affichage et audit.';
comment on column public.data_sources.metric_priorities is
  'Ordre des sources par famille (activities, heart_rate, resting_hr, hrv, sleep, weight).';

-- -----------------------------------------------------------------------------
-- Lots d'import (historique, traçabilité « date d'importation »)
-- -----------------------------------------------------------------------------
create table public.import_batches (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  source_type    public.source_type not null
                 check (source_type in ('health_connect', 'healthkit', 'file_import')),
  label          text check (char_length(label) <= 200),
  algorithm      text not null default 'integrations.activity_dedup@1.0.0',
  created_count  integer not null default 0,
  merged_count   integer not null default 0,
  ignored_count  integer not null default 0,
  known_count    integer not null default 0,
  sleep_count    integer not null default 0,
  daily_count    integer not null default 0,
  weight_count   integer not null default 0,
  -- Données de santé non importées faute de consentement santé (comptées, jamais stockées).
  skipped_health integer not null default 0,
  created_at     timestamptz not null default now()
);
create index import_batches_user_idx on public.import_batches (user_id, created_at desc);
alter table public.import_batches enable row level security;
revoke all on public.import_batches from anon, authenticated;
grant select on public.import_batches to authenticated;
create policy "import_batches: lecture du propriétaire"
  on public.import_batches for select to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Lien entre une activité Tandem et une séance d'une source externe.
-- Une ligne par (source, identifiant externe) : réimporter ne crée jamais de doublon.
-- activity_id null : séance ignorée (doublon) ou activité supprimée depuis ; la ligne reste
-- pour qu'une synchronisation suivante ne la réimporte pas.
-- -----------------------------------------------------------------------------
create table public.activity_imports (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  activity_id  uuid references public.activities (id) on delete set null,
  batch_id     uuid references public.import_batches (id) on delete set null,
  source_type  public.source_type not null
               check (source_type in ('health_connect', 'healthkit', 'file_import')),
  external_id  text not null check (char_length(external_id) between 1 and 128),
  origin       text check (char_length(origin) <= 120),
  source_sport text check (char_length(source_sport) <= 40),
  started_at   timestamptz not null,
  duration_s   integer not null check (duration_s between 60 and 86400),
  resolution   text not null check (resolution in ('created', 'merged', 'ignored')),
  fill_only    boolean not null default false,
  -- Valeurs (hors santé) d'une activité avant fusion, pour la restaurer si la source est retirée.
  previous     jsonb check (previous is null or jsonb_typeof(previous) = 'object'),
  imported_at  timestamptz not null default now(),
  unique (user_id, source_type, external_id),
  check (previous is null or resolution = 'merged')
);
create index activity_imports_activity_idx on public.activity_imports (activity_id)
  where activity_id is not null;
alter table public.activity_imports enable row level security;
revoke all on public.activity_imports from anon, authenticated;
grant select on public.activity_imports to authenticated;
create policy "activity_imports: lecture du propriétaire"
  on public.activity_imports for select to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Sommeil mesuré : donnée de santé (art. 9 RGPD), sous consentement health_data.
-- local_date : jour du réveil. Le sommeil déclaré reste dans daily_checkins ; le moteur de
-- récupération préfère la mesure (cahier § 13.5).
-- -----------------------------------------------------------------------------
create table public.sleep_records (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  local_date   date not null,
  started_at   timestamptz not null,
  ended_at     timestamptz not null,
  asleep_min   smallint not null check (asleep_min between 0 and 1080),
  awake_min    smallint check (awake_min between 0 and 1080),
  deep_min     smallint check (deep_min between 0 and 1080),
  light_min    smallint check (light_min between 0 and 1080),
  rem_min      smallint check (rem_min between 0 and 1080),
  source_type  public.source_type not null,
  data_quality public.data_quality not null default 'measured',
  external_id  text not null check (char_length(external_id) between 1 and 128),
  origin       text check (char_length(origin) <= 120),
  imported_at  timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (user_id, source_type, external_id),
  check (ended_at > started_at and ended_at - started_at <= interval '24 hours')
);
create index sleep_records_user_date_idx on public.sleep_records (user_id, local_date);
create trigger sleep_records_updated_at before update on public.sleep_records
  for each row execute function private.set_updated_at();
create trigger sleep_records_event after insert or update or delete on public.sleep_records
  for each statement execute function private.emit_profile_event('recovery.sleep_changed');
create trigger sleep_records_audit after insert or update or delete on public.sleep_records
  for each row execute function private.audit_health_write();
alter table public.sleep_records enable row level security;
revoke all on public.sleep_records from anon, authenticated;
-- Lecture et suppression par le propriétaire ; écriture par import_health_data uniquement.
grant select, delete on public.sleep_records to authenticated;
create policy "sleep_records: propriétaire sous consentement santé"
  on public.sleep_records for all to authenticated
  using (user_id = (select auth.uid()) and (select public.has_consent('health_data')))
  with check (user_id = (select auth.uid()) and (select public.has_consent('health_data')));

-- -----------------------------------------------------------------------------
-- Provenance détaillée des mesures importées
-- -----------------------------------------------------------------------------
alter table public.recovery_metrics
  add column origin text check (char_length(origin) <= 120);
alter table public.body_measurements
  add column origin text check (char_length(origin) <= 120),
  add column imported_at timestamptz,
  add constraint body_measurements_source_external_key unique (user_id, source_type, external_id);

-- -----------------------------------------------------------------------------
-- Retrait du consentement santé : efface aussi le sommeil mesuré.
-- -----------------------------------------------------------------------------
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
  delete from public.recovery_metrics where user_id = new.user_id;
  delete from public.sleep_records where user_id = new.user_id;
  insert into public.audit_logs (user_id, actor, action, target)
  values (new.user_id, 'system', 'health_data.erased', 'consent_withdrawal');
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Libellé fixe de chaque source (clé de data_sources avec user_id et source_type).
-- -----------------------------------------------------------------------------
create function private.import_source_label(p_source public.source_type)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_source
    when 'health_connect' then 'Health Connect'
    when 'healthkit' then 'Apple Santé'
    when 'file_import' then 'Fichiers FIT / TCX'
  end
$$;

-- -----------------------------------------------------------------------------
-- Import d'un lot normalisé.
-- p_payload = { activities: [...], sleep: [...], daily: [...], weights: [...] } (schéma Zod
-- importPayloadSchema). Chaque activité porte la décision confirmée par l'utilisateur :
-- create, merge (target_id, fill_only) ou ignore (target_id facultatif).
-- security definer : seule voie qui pose source_type, data_quality « measured »,
-- external_id et imported_at. Toutes les requêtes filtrent explicitement sur auth.uid().
-- -----------------------------------------------------------------------------
create function public.import_health_data(
  p_source public.source_type,
  p_payload jsonb,
  p_timezone text default 'Europe/Paris',
  p_label text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  health boolean;
  v_batch uuid;
  v_id uuid;
  t public.activities;
  item record;
  n_created integer := 0;
  n_merged integer := 0;
  n_ignored integer := 0;
  n_known integer := 0;
  n_sleep integer := 0;
  n_daily integer := 0;
  n_weight integer := 0;
  n_skipped integer := 0;
  has_hr boolean;
begin
  if uid is null then
    raise exception 'authentification requise' using errcode = 'insufficient_privilege';
  end if;
  if p_source is null or p_source not in ('health_connect', 'healthkit', 'file_import') then
    raise exception 'source non prise en charge' using errcode = 'invalid_parameter_value';
  end if;
  health := public.has_consent('health_data');
  -- Les sources santé synchronisées exigent leur consentement d'intégration et le consentement
  -- santé ; un fichier importé à la main n'exige que le second pour ses données de santé.
  if p_source = 'health_connect' and not public.has_consent('integration_health_connect') then
    raise exception 'consentement Health Connect requis' using errcode = 'insufficient_privilege';
  end if;
  if p_source = 'healthkit' and not public.has_consent('integration_healthkit') then
    raise exception 'consentement Apple Santé requis' using errcode = 'insufficient_privilege';
  end if;
  if p_source in ('health_connect', 'healthkit') and not health then
    raise exception 'consentement santé requis' using errcode = 'insufficient_privilege';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or octet_length(p_payload::text) > 2000000 then
    raise exception 'lot invalide' using errcode = 'invalid_parameter_value';
  end if;
  if coalesce(jsonb_array_length(p_payload -> 'activities'), 0) > 500
     or coalesce(jsonb_array_length(p_payload -> 'sleep'), 0) > 400
     or coalesce(jsonb_array_length(p_payload -> 'daily'), 0) > 400
     or coalesce(jsonb_array_length(p_payload -> 'weights'), 0) > 1000 then
    raise exception 'lot trop volumineux' using errcode = 'program_limit_exceeded';
  end if;
  if p_timezone is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'fuseau horaire inconnu' using errcode = 'invalid_parameter_value';
  end if;

  insert into public.import_batches (user_id, source_type, label)
  values (uid, p_source, left(p_label, 200))
  returning id into v_batch;

  -- ---------- Activités ----------
  for item in
    select * from jsonb_to_recordset(coalesce(p_payload -> 'activities', '[]'::jsonb)) as x(
      action text, target_id uuid, fill_only boolean, external_id text, origin text,
      source_sport text, sport public.sport_type, title text, started_at timestamptz,
      duration_s integer, distance_m numeric, elevation_gain_m numeric, avg_cadence_spm smallint,
      energy_kcal integer, avg_hr smallint, max_hr smallint)
  loop
    if item.external_id is null or item.started_at is null or item.duration_s is null
       or item.sport is null then
      raise exception 'activité importée incomplète' using errcode = 'invalid_parameter_value';
    end if;
    -- Idempotence : déjà vue (créée, fusionnée, ignorée ou supprimée depuis).
    if exists (select 1 from public.activity_imports
               where user_id = uid and source_type = p_source and external_id = item.external_id)
       or exists (select 1 from public.activities
                  where user_id = uid and source_type = p_source and external_id = item.external_id) then
      n_known := n_known + 1;
      continue;
    end if;
    has_hr := health and (item.avg_hr is not null or item.max_hr is not null);
    if not health and (item.avg_hr is not null or item.max_hr is not null) then
      n_skipped := n_skipped + 1;
    end if;

    if item.action = 'create' then
      insert into public.activities (user_id, sport, title, started_at, timezone, duration_s,
        distance_m, elevation_gain_m, avg_cadence_spm, energy_kcal, energy_quality, source_type,
        data_quality, external_id, imported_at)
      values (uid, item.sport, nullif(left(btrim(item.title), 80), ''), item.started_at,
        p_timezone, item.duration_s, item.distance_m, item.elevation_gain_m, item.avg_cadence_spm,
        item.energy_kcal, case when item.energy_kcal is not null then 'estimated'::public.data_quality end,
        p_source, 'measured', item.external_id, now())
      returning id into v_id;
      if has_hr then
        insert into public.activity_health (activity_id, user_id, avg_hr, max_hr, source_type, data_quality)
        values (v_id, uid, item.avg_hr,
          case when item.max_hr >= coalesce(item.avg_hr, 0) then item.max_hr end,
          p_source, 'measured');
      end if;
      insert into public.activity_imports (user_id, activity_id, batch_id, source_type, external_id,
        origin, source_sport, started_at, duration_s, resolution)
      values (uid, v_id, v_batch, p_source, item.external_id, left(item.origin, 120),
        left(item.source_sport, 40), item.started_at, item.duration_s, 'created');
      n_created := n_created + 1;

    elsif item.action = 'merge' then
      select * into t from public.activities
      where id = item.target_id and user_id = uid
      for update;
      if not found then
        raise exception 'activité à compléter introuvable' using errcode = 'foreign_key_violation';
      end if;
      if coalesce(item.fill_only, false) then
        -- Complément seul : seuls les champs vides sont remplis.
        update public.activities set
          distance_m = coalesce(distance_m, item.distance_m),
          elevation_gain_m = coalesce(elevation_gain_m, item.elevation_gain_m),
          avg_cadence_spm = coalesce(avg_cadence_spm, item.avg_cadence_spm),
          energy_quality = case when energy_kcal is null and item.energy_kcal is not null
                                then 'estimated'::public.data_quality else energy_quality end,
          energy_kcal = coalesce(energy_kcal, item.energy_kcal),
          title = coalesce(title, nullif(left(btrim(item.title), 80), ''))
        where id = t.id;
        if has_hr then
          insert into public.activity_health (activity_id, user_id, avg_hr, max_hr, source_type, data_quality)
          values (t.id, uid, item.avg_hr,
            case when item.max_hr >= coalesce(item.avg_hr, 0) then item.max_hr end,
            p_source, 'measured')
          on conflict (activity_id) do update set
            avg_hr = coalesce(public.activity_health.avg_hr, excluded.avg_hr),
            max_hr = case
              when coalesce(public.activity_health.max_hr, excluded.max_hr)
                   >= coalesce(public.activity_health.avg_hr, excluded.avg_hr, 0)
                then coalesce(public.activity_health.max_hr, excluded.max_hr)
            end;
        end if;
      else
        -- Fusion : les mesures de la source remplacent celles de l'activité ; l'effort perçu,
        -- la fatigue, les notes, le sport et la séance prévue restent ceux de l'utilisateur.
        update public.activities set
          duration_s = item.duration_s,
          distance_m = coalesce(item.distance_m, distance_m),
          elevation_gain_m = coalesce(item.elevation_gain_m, elevation_gain_m),
          avg_cadence_spm = coalesce(item.avg_cadence_spm, avg_cadence_spm),
          energy_quality = case when item.energy_kcal is not null
                                then 'estimated'::public.data_quality else energy_quality end,
          energy_kcal = coalesce(item.energy_kcal, energy_kcal),
          title = coalesce(title, nullif(left(btrim(item.title), 80), '')),
          data_quality = 'measured'
        where id = t.id;
        if has_hr then
          insert into public.activity_health (activity_id, user_id, avg_hr, max_hr, source_type, data_quality)
          values (t.id, uid, item.avg_hr,
            case when item.max_hr >= coalesce(item.avg_hr, 0) then item.max_hr end,
            p_source, 'measured')
          on conflict (activity_id) do update set
            avg_hr = coalesce(excluded.avg_hr, public.activity_health.avg_hr),
            max_hr = case
              when coalesce(excluded.max_hr, public.activity_health.max_hr)
                   >= coalesce(excluded.avg_hr, public.activity_health.avg_hr, 0)
                then coalesce(excluded.max_hr, public.activity_health.max_hr)
            end,
            source_type = excluded.source_type,
            data_quality = 'measured';
        end if;
      end if;
      insert into public.activity_imports (user_id, activity_id, batch_id, source_type, external_id,
        origin, source_sport, started_at, duration_s, resolution, fill_only, previous)
      values (uid, t.id, v_batch, p_source, item.external_id, left(item.origin, 120),
        left(item.source_sport, 40), item.started_at, item.duration_s, 'merged',
        coalesce(item.fill_only, false),
        jsonb_build_object('duration_s', t.duration_s, 'distance_m', t.distance_m,
          'elevation_gain_m', t.elevation_gain_m, 'avg_cadence_spm', t.avg_cadence_spm,
          'energy_kcal', t.energy_kcal, 'energy_quality', t.energy_quality,
          'data_quality', t.data_quality, 'title', t.title));
      n_merged := n_merged + 1;

    elsif item.action = 'ignore' then
      insert into public.activity_imports (user_id, activity_id, batch_id, source_type, external_id,
        origin, source_sport, started_at, duration_s, resolution)
      values (uid,
        (select id from public.activities where id = item.target_id and user_id = uid),
        v_batch, p_source, item.external_id, left(item.origin, 120), left(item.source_sport, 40),
        item.started_at, item.duration_s, 'ignored');
      n_ignored := n_ignored + 1;
    else
      raise exception 'décision d''import inconnue' using errcode = 'invalid_parameter_value';
    end if;
  end loop;

  -- ---------- Sommeil, FC de repos / VFC, poids : données de santé ----------
  if health then
    insert into public.sleep_records (user_id, local_date, started_at, ended_at, asleep_min,
      awake_min, deep_min, light_min, rem_min, source_type, data_quality, external_id, origin,
      imported_at)
    select uid, x.local_date, x.started_at, x.ended_at, x.asleep_min, x.awake_min, x.deep_min,
      x.light_min, x.rem_min, p_source, 'measured', x.external_id, left(x.origin, 120), now()
    from jsonb_to_recordset(coalesce(p_payload -> 'sleep', '[]'::jsonb)) as x(
      local_date date, started_at timestamptz, ended_at timestamptz, asleep_min smallint,
      awake_min smallint, deep_min smallint, light_min smallint, rem_min smallint,
      external_id text, origin text)
    on conflict (user_id, source_type, external_id) do update set
      local_date = excluded.local_date, started_at = excluded.started_at,
      ended_at = excluded.ended_at, asleep_min = excluded.asleep_min,
      awake_min = excluded.awake_min, deep_min = excluded.deep_min,
      light_min = excluded.light_min, rem_min = excluded.rem_min, origin = excluded.origin,
      imported_at = excluded.imported_at;
    get diagnostics n_sleep = row_count;

    -- Une ligne par jour et par source : la mesure de l'appareil coexiste avec la saisie
    -- manuelle (le moteur préfère la mesure). La douleur reste déclarative.
    insert into public.recovery_metrics (user_id, local_date, resting_hr, hrv_rmssd_ms,
      source_type, data_quality, external_id, origin, imported_at)
    select uid, x.local_date, x.resting_hr, x.hrv_rmssd_ms, p_source, 'measured', x.external_id,
      left(x.origin, 120), now()
    from jsonb_to_recordset(coalesce(p_payload -> 'daily', '[]'::jsonb)) as x(
      local_date date, resting_hr smallint, hrv_rmssd_ms numeric, external_id text, origin text)
    where num_nonnulls(x.resting_hr, x.hrv_rmssd_ms) > 0
    on conflict (user_id, local_date, source_type) do update set
      resting_hr = coalesce(excluded.resting_hr, public.recovery_metrics.resting_hr),
      hrv_rmssd_ms = coalesce(excluded.hrv_rmssd_ms, public.recovery_metrics.hrv_rmssd_ms),
      external_id = excluded.external_id, origin = excluded.origin,
      imported_at = excluded.imported_at, data_quality = 'measured';
    get diagnostics n_daily = row_count;

    insert into public.body_measurements (user_id, measured_at, weight_kg, source_type,
      data_quality, external_id, origin, imported_at)
    select uid, x.measured_at, x.weight_kg, p_source, 'measured', x.external_id,
      left(x.origin, 120), now()
    from jsonb_to_recordset(coalesce(p_payload -> 'weights', '[]'::jsonb)) as x(
      measured_at timestamptz, weight_kg numeric, external_id text, origin text)
    on conflict (user_id, source_type, external_id) do nothing;
    get diagnostics n_weight = row_count;
  else
    n_skipped := n_skipped
      + coalesce(jsonb_array_length(p_payload -> 'sleep'), 0)
      + coalesce(jsonb_array_length(p_payload -> 'daily'), 0)
      + coalesce(jsonb_array_length(p_payload -> 'weights'), 0);
  end if;

  update public.import_batches set
    created_count = n_created, merged_count = n_merged, ignored_count = n_ignored,
    known_count = n_known, sleep_count = n_sleep, daily_count = n_daily,
    weight_count = n_weight, skipped_health = n_skipped
  where id = v_batch;

  insert into public.data_sources (user_id, source_type, label, last_synced_at)
  values (uid, p_source, private.import_source_label(p_source), now())
  on conflict (user_id, source_type, label) do update set last_synced_at = now(), is_active = true;

  -- Événement de domaine (cahier § 3.2) et journal : compteurs seulement, aucun contenu.
  insert into public.domain_events (user_id, event_type, aggregate_type, aggregate_id, payload)
  values (uid, 'integration.import_completed', 'import_batch', v_batch::text,
    jsonb_build_object('source', p_source, 'created', n_created, 'merged', n_merged));
  insert into public.audit_logs (user_id, actor, action, target, metadata)
  values (uid, 'user', 'integration.import', p_source::text,
    jsonb_build_object('batch', v_batch, 'activities', n_created + n_merged,
      'health_rows', n_sleep + n_daily + n_weight));

  return jsonb_build_object(
    'batch_id', v_batch, 'created', n_created, 'merged', n_merged, 'ignored', n_ignored,
    'known', n_known, 'sleep', n_sleep, 'daily', n_daily, 'weights', n_weight,
    'skipped_health', n_skipped);
end;
$$;
revoke all on function public.import_health_data(public.source_type, jsonb, text, text) from public, anon;
grant execute on function public.import_health_data(public.source_type, jsonb, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Suppression de tout ce qu'une source a importé (déconnexion, révocation, RGPD art. 17).
-- Les activités créées par la source sont supprimées ; celles qu'elle avait complétées
-- retrouvent leurs valeurs d'avant la fusion (sauf si une autre source les a complétées
-- depuis) et perdent la fréquence cardiaque apportée par cette source.
-- -----------------------------------------------------------------------------
create function public.delete_imported_data(p_source public.source_type)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  link record;
  n_restored integer := 0;
  n_activities integer := 0;
  n_health integer := 0;
  n integer;
begin
  if uid is null then
    raise exception 'authentification requise' using errcode = 'insufficient_privilege';
  end if;
  if p_source is null or p_source not in ('health_connect', 'healthkit', 'file_import') then
    raise exception 'source non prise en charge' using errcode = 'invalid_parameter_value';
  end if;

  for link in
    select l.* from public.activity_imports l
    where l.user_id = uid and l.source_type = p_source and l.resolution = 'merged'
      and l.activity_id is not null and l.previous is not null and not l.fill_only
      and not exists (
        select 1 from public.activity_imports o
        where o.activity_id = l.activity_id and o.resolution = 'merged'
          and o.source_type <> p_source and o.imported_at > l.imported_at)
  loop
    update public.activities a set
      duration_s = (link.previous ->> 'duration_s')::integer,
      distance_m = (link.previous ->> 'distance_m')::numeric,
      elevation_gain_m = (link.previous ->> 'elevation_gain_m')::numeric,
      avg_cadence_spm = (link.previous ->> 'avg_cadence_spm')::smallint,
      energy_kcal = (link.previous ->> 'energy_kcal')::integer,
      energy_quality = (link.previous ->> 'energy_quality')::public.data_quality,
      data_quality = (link.previous ->> 'data_quality')::public.data_quality,
      title = link.previous ->> 'title'
    where a.id = link.activity_id and a.user_id = uid and a.source_type <> p_source;
    get diagnostics n = row_count;
    n_restored := n_restored + n;
  end loop;

  delete from public.activity_health where user_id = uid and source_type = p_source;
  get diagnostics n_health = row_count;
  delete from public.activities where user_id = uid and source_type = p_source;
  get diagnostics n_activities = row_count;
  delete from public.activity_imports where user_id = uid and source_type = p_source;
  delete from public.sleep_records where user_id = uid and source_type = p_source;
  get diagnostics n = row_count;
  n_health := n_health + n;
  delete from public.recovery_metrics where user_id = uid and source_type = p_source;
  get diagnostics n = row_count;
  n_health := n_health + n;
  delete from public.body_measurements where user_id = uid and source_type = p_source;
  get diagnostics n = row_count;
  n_health := n_health + n;
  delete from public.import_batches where user_id = uid and source_type = p_source;
  update public.data_sources set last_synced_at = null
  where user_id = uid and source_type = p_source;

  insert into public.audit_logs (user_id, actor, action, target, metadata)
  values (uid, 'user', 'integration.data_deleted', p_source::text,
    jsonb_build_object('activities', n_activities, 'restored', n_restored, 'health_rows', n_health));
  return jsonb_build_object('activities', n_activities, 'restored', n_restored,
    'health_rows', n_health);
end;
$$;
revoke all on function public.delete_imported_data(public.source_type) from public, anon;
grant execute on function public.delete_imported_data(public.source_type) to authenticated;

-- -----------------------------------------------------------------------------
-- Versions des algorithmes (miroir de @tandem/integrations)
-- -----------------------------------------------------------------------------
insert into public.algorithm_versions (algorithm_id, version, description) values
  ('integrations.normalization', '1.0.0',
   'Normalisation des sources (FIT, TCX, Health Connect, Apple Santé) en unités SI : durée chronométrée, cadence de course × 2 (une jambe → pas/min), FC moyenne pondérée par la durée des tours (TCX), dénivelé avec hystérésis de 2 m, sommeil = phases endormies, FC de repos et VFC rMSSD = médiane du jour, valeurs hors bornes rendues inconnues. SDNN d''Apple Santé non importée.'),
  ('integrations.activity_dedup', '1.0.0',
   'Doublons : même source et même identifiant externe (déjà importée) ; recouvrement d''au moins 50 % de la séance la plus courte avec sports compatibles. Saisie manuelle complétée par la mesure ; entre sources, la plus prioritaire l''emporte (fichier FIT, puis Health Connect / Apple Santé), la moins prioritaire ne fait que compléter les champs vides.'),
  ('recovery.readiness', '1.1.0',
   'Comme 1.0.0, avec la nuit mesurée par un appareil (sleep_records) : elle remplace la durée de sommeil déclarée ; un jour sans check-in mais avec une nuit mesurée est évalué sur les données mesurées, sans être compté comme check-in.');
