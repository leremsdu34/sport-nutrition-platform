-- =============================================================================
-- Tandem — pas quotidiens importés de Health Connect
--   * recovery_metrics.steps : total des pas du jour (agrégat Health Connect, sans double
--     comptage entre téléphone et montre). Donnée d'activité lue par les synthèses du coach.
--   * import_health_data accepte « steps » dans chaque élément de « daily ».
-- Seul le bloc des mesures quotidiennes change ; le reste de la fonction est repris tel quel
-- de 20261211100000_body_fat_import.sql.
-- =============================================================================

alter table public.recovery_metrics
  add column steps integer check (steps between 0 and 200000);
comment on column public.recovery_metrics.steps is
  'Pas du jour local (total mesuré par les appareils, via Health Connect).';

-- Une ligne peut ne porter que des pas : la contrainte « au moins une mesure » les inclut.
do $$
declare
  c text;
begin
  for c in
    select conname from pg_catalog.pg_constraint
    where conrelid = 'public.recovery_metrics'::regclass and contype = 'c'
      and pg_catalog.pg_get_constraintdef(oid) ilike '%num_nonnulls(resting_hr, hrv_rmssd_ms, pain_area)%'
  loop
    execute format('alter table public.recovery_metrics drop constraint %I', c);
  end loop;
end;
$$;
alter table public.recovery_metrics
  add constraint recovery_metrics_has_value
  check (num_nonnulls(resting_hr, hrv_rmssd_ms, pain_area, steps) > 0);

create or replace function public.import_health_data(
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
    -- Les pas du jour remplacent la valeur précédente (le total grandit au fil de la journée).
    insert into public.recovery_metrics (user_id, local_date, resting_hr, hrv_rmssd_ms, steps,
      source_type, data_quality, external_id, origin, imported_at)
    select uid, x.local_date, x.resting_hr, x.hrv_rmssd_ms, x.steps, p_source, 'measured',
      x.external_id, left(x.origin, 120), now()
    from jsonb_to_recordset(coalesce(p_payload -> 'daily', '[]'::jsonb)) as x(
      local_date date, resting_hr smallint, hrv_rmssd_ms numeric, steps integer,
      external_id text, origin text)
    where num_nonnulls(x.resting_hr, x.hrv_rmssd_ms, x.steps) > 0
      and (x.steps is null or x.steps between 0 and 200000)
    on conflict (user_id, local_date, source_type) do update set
      resting_hr = coalesce(excluded.resting_hr, public.recovery_metrics.resting_hr),
      hrv_rmssd_ms = coalesce(excluded.hrv_rmssd_ms, public.recovery_metrics.hrv_rmssd_ms),
      steps = coalesce(excluded.steps, public.recovery_metrics.steps),
      external_id = excluded.external_id, origin = excluded.origin,
      imported_at = excluded.imported_at, data_quality = 'measured';
    get diagnostics n_daily = row_count;

    -- Mesures corporelles : poids, masse grasse de la balance, ou les deux. Une mesure déjà
    -- importée sans masse grasse la reçoit si elle arrive plus tard (autorisation ajoutée
    -- après coup) ; rien d'autre n'est réécrit.
    insert into public.body_measurements (user_id, measured_at, weight_kg, body_fat_pct,
      body_fat_method, source_type, data_quality, external_id, origin, imported_at)
    select uid, x.measured_at, x.weight_kg, round(x.body_fat_pct, 1),
      case when x.body_fat_pct is not null then 'smart_scale' end, p_source, 'measured',
      x.external_id, left(x.origin, 120), now()
    from jsonb_to_recordset(coalesce(p_payload -> 'weights', '[]'::jsonb)) as x(
      measured_at timestamptz, weight_kg numeric, body_fat_pct numeric, external_id text,
      origin text)
    where num_nonnulls(x.weight_kg, x.body_fat_pct) > 0
    on conflict (user_id, source_type, external_id) do update set
      body_fat_pct = excluded.body_fat_pct, body_fat_method = excluded.body_fat_method,
      imported_at = excluded.imported_at
    where public.body_measurements.body_fat_pct is null
      and excluded.body_fat_pct is not null;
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

