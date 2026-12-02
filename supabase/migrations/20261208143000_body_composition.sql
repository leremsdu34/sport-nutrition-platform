-- =============================================================================
-- Tandem — module composition corporelle (cahier § 4 et § 6 ; Phase 3 « hors périmètre »)
--   * body_measurements : la pesée devient une mesure complète (poids, masse grasse, masse
--     musculaire, tours de taille, hanches, poitrine, bras, cuisse). Le poids devient
--     facultatif : un tour de taille seul est une mesure valable.
--   * body_composition_goals : cibles personnelles (poids, masse grasse, tour de taille, date).
--   * trois versions d'algorithmes (tendance du poids, composition, progression vers la cible).
-- Données de santé (art. 9 RGPD) : consentement health_data (RLS), écritures journalisées
-- sans contenu, effacement au retrait du consentement.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Mesures corporelles : nouvelles colonnes
-- -----------------------------------------------------------------------------
alter table public.body_measurements
  alter column weight_kg drop not null,
  add column body_fat_pct    numeric(4, 1) check (body_fat_pct between 2 and 70),
  add column body_fat_method text check (body_fat_method in
                               ('smart_scale', 'skinfold', 'dexa', 'tape', 'other')),
  add column muscle_mass_kg  numeric(5, 2) check (muscle_mass_kg between 5 and 200),
  add column waist_cm        numeric(4, 1) check (waist_cm between 30 and 250),
  add column hip_cm          numeric(4, 1) check (hip_cm between 40 and 250),
  add column chest_cm        numeric(4, 1) check (chest_cm between 40 and 250),
  add column arm_cm          numeric(4, 1) check (arm_cm between 10 and 100),
  add column thigh_cm        numeric(4, 1) check (thigh_cm between 20 and 150),
  add constraint body_measurements_not_empty check (
    num_nonnulls(weight_kg, body_fat_pct, muscle_mass_kg, waist_cm, hip_cm, chest_cm, arm_cm,
                 thigh_cm) > 0),
  add constraint body_measurements_fat_method check (
    body_fat_method is null or body_fat_pct is not null),
  add constraint body_measurements_muscle_below_weight check (
    muscle_mass_kg is null or weight_kg is null or muscle_mass_kg < weight_kg);

comment on column public.body_measurements.body_fat_pct is
  'Masse grasse en % du poids, telle que mesurée (balance, plis cutanés, DEXA…).';
comment on column public.body_measurements.body_fat_method is
  'Méthode de mesure de la masse grasse : les méthodes ne se comparent pas entre elles.';
comment on column public.body_measurements.muscle_mass_kg is
  'Masse musculaire affichée par une balance à impédance (estimation de l''appareil).';
comment on column public.body_measurements.waist_cm is 'Tour de taille (cm), au nombril.';

grant insert (measured_at, weight_kg, body_fat_pct, body_fat_method, muscle_mass_kg, waist_cm,
              hip_cm, chest_cm, arm_cm, thigh_cm)
  on public.body_measurements to authenticated;

-- -----------------------------------------------------------------------------
-- Cibles de composition corporelle (une ligne par utilisateur). Donnée de santé.
-- -----------------------------------------------------------------------------
create table public.body_composition_goals (
  user_id             uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  target_weight_kg    numeric(5, 2) check (target_weight_kg between 20 and 400),
  target_body_fat_pct numeric(4, 1) check (target_body_fat_pct between 3 and 60),
  target_waist_cm     numeric(4, 1) check (target_waist_cm between 30 and 250),
  target_date         date,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint body_composition_goals_not_empty check (
    num_nonnulls(target_weight_kg, target_body_fat_pct, target_waist_cm) > 0)
);
comment on table public.body_composition_goals is
  'Cibles personnelles de composition corporelle. Le moteur mesure l''écart, il ne fixe rien.';
create trigger body_composition_goals_updated_at before update on public.body_composition_goals
  for each row execute function private.set_updated_at();
create trigger body_composition_goals_event
  after insert or update or delete on public.body_composition_goals
  for each statement execute function private.emit_profile_event('body.goal_changed');
create trigger body_composition_goals_audit
  after insert or update or delete on public.body_composition_goals
  for each row execute function private.audit_health_write();
alter table public.body_composition_goals enable row level security;
revoke all on public.body_composition_goals from anon, authenticated;
grant select, delete on public.body_composition_goals to authenticated;
grant insert (target_weight_kg, target_body_fat_pct, target_waist_cm, target_date)
  on public.body_composition_goals to authenticated;
grant update (target_weight_kg, target_body_fat_pct, target_waist_cm, target_date)
  on public.body_composition_goals to authenticated;
create policy "body_composition_goals: propriétaire sous consentement santé"
  on public.body_composition_goals for all to authenticated
  using (user_id = (select auth.uid()) and (select public.has_consent('health_data')))
  with check (user_id = (select auth.uid()) and (select public.has_consent('health_data')));

-- Retrait du consentement santé : les cibles partent avec les mesures. Trigger distinct de
-- private.erase_health_data_on_withdrawal pour ne pas réécrire cette fonction ici.
create function private.erase_body_goals_on_withdrawal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.body_composition_goals where user_id = new.user_id;
  return null;
end;
$$;
create trigger user_consents_body_goals_withdrawal after insert on public.user_consents
  for each row when (new.consent_type = 'health_data' and not new.granted)
  execute function private.erase_body_goals_on_withdrawal();

-- -----------------------------------------------------------------------------
-- Versions d'algorithmes (miroir de packages/body-composition-engine/src/algorithms.ts)
-- -----------------------------------------------------------------------------
insert into public.algorithm_versions (algorithm_id, version, description) values
  ('body.weight_trend', '1.0.0',
   'Poids du jour (mesure d''appareil préférée à la saisie, moyenne des pesées du jour), tendance lissée par moyenne mobile exponentielle (α = 0,1 par jour, ajusté aux jours sans pesée), rythme en kg et en % par semaine par moindres carrés sur 28 jours (4 pesées sur 10 jours minimum).'),
  ('body.composition', '1.0.0',
   'Masse grasse et masse maigre déduites du poids et du pourcentage de masse grasse de la même mesure ; variations entre la première et la dernière mesure de la période, à méthode identique uniquement.'),
  ('body.goal_progress', '1.0.0',
   'Rythme comparé à l''objectif principal (perte de gras : -0,25 à -1 % par semaine ; prise de muscle : +0,1 à +0,5 % ; recomposition et maintien : ±0,25 %), écart à la cible et projection au rythme actuel (au plus 2 ans).');
