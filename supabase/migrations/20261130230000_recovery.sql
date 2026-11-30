-- =============================================================================
-- Tandem — migration 0004 : charge d'entraînement et récupération (Phase 5, cahier § 6)
--   * check-in quotidien déclaratif : sommeil (durée, qualité), fatigue, stress, courbatures
--   * mesures de récupération (données de santé) : FC de repos, VFC (rMSSD), douleur déclarée ;
--     saisies à la main (déclarées) ou importées d'un appareil en Phase 10 (mesurées),
--     sous consentement health_data, journalisées, effacées au retrait du consentement
--   * sensibilité des alertes de charge choisie par l'utilisateur (pas de règle universelle)
--   * versions des algorithmes de charge, progression, récupération et bilans
-- La charge (sRPE, TRIMP, tonnage) est recalculée par les moteurs à partir des activités : elle
-- n'est pas stockée, pour ne jamais diverger de ses entrées (voir docs/product/phase-5).
-- Mêmes conventions que les migrations précédentes.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Sensibilité des alertes de charge (préférences d'entraînement)
-- -----------------------------------------------------------------------------
alter table public.user_training_preferences
  add column load_sensitivity text not null default 'standard'
    check (load_sensitivity in ('conservative', 'standard', 'relaxed'));
comment on column public.user_training_preferences.load_sensitivity is
  'Sensibilité des signaux de charge et de récupération : prudente, standard ou souple.';

-- -----------------------------------------------------------------------------
-- Check-in quotidien (déclaratif)
-- -----------------------------------------------------------------------------
create table public.daily_checkins (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_date         date not null,
  sleep_duration_min smallint check (sleep_duration_min between 0 and 1080),
  sleep_quality      smallint check (sleep_quality between 1 and 5),
  fatigue            smallint check (fatigue between 1 and 5),
  stress             smallint check (stress between 1 and 5),
  soreness           smallint check (soreness between 1 and 5),
  note               text check (char_length(note) <= 280),
  source_type        public.source_type not null default 'manual',
  data_quality       public.data_quality not null default 'declared',
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (user_id, local_date),
  check (num_nonnulls(sleep_duration_min, sleep_quality, fatigue, stress, soreness) > 0)
);
comment on table public.daily_checkins is
  'Ressenti du jour. Fatigue, stress, courbatures : 1 = rien, 5 = maximum ; sommeil : 1 = très mauvais, 5 = excellent.';
create trigger daily_checkins_updated_at before update on public.daily_checkins
  for each row execute function private.set_updated_at();
create trigger daily_checkins_event after insert or update or delete on public.daily_checkins
  for each statement execute function private.emit_profile_event('recovery.checkin_changed');
alter table public.daily_checkins enable row level security;
revoke all on public.daily_checkins from anon, authenticated;
grant select, delete on public.daily_checkins to authenticated;
grant insert (local_date, sleep_duration_min, sleep_quality, fatigue, stress, soreness, note)
  on public.daily_checkins to authenticated;
grant update (sleep_duration_min, sleep_quality, fatigue, stress, soreness, note)
  on public.daily_checkins to authenticated;
create policy "daily_checkins: accès du propriétaire"
  on public.daily_checkins for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Mesures de récupération : données de santé (art. 9 RGPD)
-- Une ligne par jour et par source : une saisie manuelle et un import montre coexistent,
-- le moteur choisit selon la provenance (mesuré > déclaré).
-- -----------------------------------------------------------------------------
create table public.recovery_metrics (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_date    date not null,
  resting_hr    smallint check (resting_hr between 25 and 150),
  hrv_rmssd_ms  numeric(5, 1) check (hrv_rmssd_ms > 0 and hrv_rmssd_ms <= 500),
  pain_area     text check (pain_area in ('neck', 'shoulder', 'elbow', 'wrist_hand', 'back',
                                          'hip', 'knee', 'ankle_foot', 'thigh', 'calf', 'other')),
  pain_level    smallint check (pain_level between 1 and 10),
  source_type   public.source_type not null default 'manual',
  data_quality  public.data_quality not null default 'declared',
  external_id   text check (char_length(external_id) <= 128),
  imported_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (user_id, local_date, source_type),
  check (pain_level is null or pain_area is not null),
  check (num_nonnulls(resting_hr, hrv_rmssd_ms, pain_area) > 0)
);
comment on column public.recovery_metrics.hrv_rmssd_ms is
  'Variabilité de la fréquence cardiaque, rMSSD en millisecondes (mesure du matin).';
create index recovery_metrics_user_date_idx on public.recovery_metrics (user_id, local_date);
create trigger recovery_metrics_updated_at before update on public.recovery_metrics
  for each row execute function private.set_updated_at();
create trigger recovery_metrics_event after insert or update or delete on public.recovery_metrics
  for each statement execute function private.emit_profile_event('recovery.metrics_changed');
create trigger recovery_metrics_audit after insert or update or delete on public.recovery_metrics
  for each row execute function private.audit_health_write();
alter table public.recovery_metrics enable row level security;
revoke all on public.recovery_metrics from anon, authenticated;
grant select, delete on public.recovery_metrics to authenticated;
-- source_type, data_quality, external_id, imported_at : réservés aux imports serveur (Phase 10).
grant insert (local_date, resting_hr, hrv_rmssd_ms, pain_area, pain_level)
  on public.recovery_metrics to authenticated;
grant update (resting_hr, hrv_rmssd_ms, pain_area, pain_level)
  on public.recovery_metrics to authenticated;
create policy "recovery_metrics: propriétaire sous consentement santé"
  on public.recovery_metrics for all to authenticated
  using (user_id = (select auth.uid()) and (select public.has_consent('health_data')))
  with check (user_id = (select auth.uid()) and (select public.has_consent('health_data')));

-- Retrait du consentement santé : efface aussi les mesures de récupération.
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
  insert into public.audit_logs (user_id, actor, action, target)
  values (new.user_id, 'system', 'health_data.erased', 'consent_withdrawal');
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Enregistrement atomique du check-in d'un jour et de ses mesures saisies à la main.
-- security invoker : RLS et droits par colonne s'appliquent comme pour un appel direct.
-- p_checkin null efface le check-in ; p_health null efface la mesure manuelle du jour
-- (les mesures importées d'un appareil ne sont jamais touchées).
-- -----------------------------------------------------------------------------
create function public.save_checkin(p_date date, p_checkin jsonb, p_health jsonb default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c public.daily_checkins;
  h public.recovery_metrics;
begin
  if (select auth.uid()) is null then
    raise exception 'authentification requise' using errcode = 'insufficient_privilege';
  end if;
  if p_date is null then
    raise exception 'date attendue' using errcode = 'invalid_parameter_value';
  end if;

  if p_checkin is null or jsonb_typeof(p_checkin) = 'null' then
    delete from public.daily_checkins where local_date = p_date;
  else
    c := jsonb_populate_record(null::public.daily_checkins, p_checkin);
    insert into public.daily_checkins (local_date, sleep_duration_min, sleep_quality, fatigue,
      stress, soreness, note)
    values (p_date, c.sleep_duration_min, c.sleep_quality, c.fatigue, c.stress, c.soreness, c.note)
    on conflict (user_id, local_date) do update set
      sleep_duration_min = excluded.sleep_duration_min, sleep_quality = excluded.sleep_quality,
      fatigue = excluded.fatigue, stress = excluded.stress, soreness = excluded.soreness,
      note = excluded.note;
  end if;

  if p_health is null or jsonb_typeof(p_health) = 'null' then
    -- Sans consentement, la RLS masque la ligne : rien n'est effacé ni révélé.
    delete from public.recovery_metrics where local_date = p_date and source_type = 'manual';
  else
    h := jsonb_populate_record(null::public.recovery_metrics, p_health);
    insert into public.recovery_metrics (local_date, resting_hr, hrv_rmssd_ms, pain_area, pain_level)
    values (p_date, h.resting_hr, h.hrv_rmssd_ms, h.pain_area, h.pain_level)
    on conflict (user_id, local_date, source_type) do update set
      resting_hr = excluded.resting_hr, hrv_rmssd_ms = excluded.hrv_rmssd_ms,
      pain_area = excluded.pain_area, pain_level = excluded.pain_level;
  end if;
end;
$$;
revoke all on function public.save_checkin(date, jsonb, jsonb) from public, anon;
grant execute on function public.save_checkin(date, jsonb, jsonb) to authenticated;

-- -----------------------------------------------------------------------------
-- Versions des algorithmes (miroir de training-engine et recovery-engine)
-- -----------------------------------------------------------------------------
insert into public.algorithm_versions (algorithm_id, version, description) values
  ('training.session_load', '1.0.0',
   'Charge par séance, une série par méthode jamais additionnées : session-RPE (minutes x RPE CR-10), TRIMP de Banister à partir de la FC moyenne (coefficients hommes / femmes, moyenne sans sexe renseigné), tonnage de musculation (kg).'),
  ('training.progression', '1.0.0',
   'Résumé de période, comparaison à la période précédente de même durée, tendance linéaire (moindres carrés), progression par exercice (1RM estimé, sinon charge, durée ou répétitions ; 3 séances minimum), volume par groupe musculaire principal, allure running pondérée par la distance.'),
  ('recovery.load_metrics', '1.0.0',
   'Par méthode : charge aiguë et chronique en EWMA 7 et 28 jours (λ = 2 / (N + 1)), rapport aigu/chronique après 28 jours, monotonie et contrainte de Foster sur 7 jours, variation des 7 derniers jours par rapport aux 4 blocs précédents après 35 jours.'),
  ('recovery.baselines', '1.0.0',
   'Lignes de base personnelles : moyenne des 7 derniers jours contre moyenne et écart-type des 60 jours précédents ; minimum 14 jours (FC de repos, sommeil) ou 21 jours (VFC, en logarithme).'),
  ('recovery.readiness', '1.0.0',
   'État du jour en trois niveaux (favorable, à surveiller, à ménager) déduit de règles listées : ressenti du check-in, douleur, sommeil et FC de repos / VFC comparés à la ligne de base, hausse de charge (seuil selon la sensibilité, relevé par le 90e centile personnel, plafonné à +25 %), monotonie, incohérences charge / récupération sur 3 jours.'),
  ('recovery.weekly_review', '1.0.0',
   'Bilan hebdomadaire chiffré : volume, charge sRPE comparée aux 4 semaines précédentes, adhérence au plan, moyennes du check-in, jours de douleur, séances sans RPE.');
