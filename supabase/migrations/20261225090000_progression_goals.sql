-- =============================================================================
-- Tandem — refonte de l'onglet Progression (demande de Remi du 12/12/2026)
--   * user_preferences.progression_layout : affichage de l'onglet en fil de cartes ou en
--     onglets (Corps, Calories, Course, Muscu), réglable dans la roue crantée.
--   * user_preferences.home_body_chart : courbe du poids sur l'accueil, masquable ;
--     weight_trend : tendance lissée des courbes, en option dans les paramètres.
--   * activity_progress_settings : niveau déclaré par activité suivie (course, musculation).
--   * activity_goals : objectifs de progression par activité (temps sur 5 km à marathon,
--     distance par semaine, 1RM estimé d'un exercice, séances par semaine).
-- Données d'entraînement (pas de santé) : accès du propriétaire, comme les séances.
-- =============================================================================

alter table public.user_preferences
  add column progression_layout text not null default 'feed'
    check (progression_layout in ('feed', 'tabs'));
comment on column public.user_preferences.progression_layout is
  'Onglet Progression : feed = toutes les cartes sur un écran, tabs = un onglet par sujet.';

alter table public.user_preferences
  add column home_body_chart boolean not null default true,
  add column weight_trend boolean not null default false;
comment on column public.user_preferences.weight_trend is
  'Courbes du suivi poids : tendance lissée affichée derrière les relevés (réglage de Progression).';
comment on column public.user_preferences.home_body_chart is
  'Accueil : courbe du poids affichée dans la carte « Mon corps » (réglage de la roue crantée).';

-- -----------------------------------------------------------------------------
-- Niveau par activité
-- -----------------------------------------------------------------------------
create table public.activity_progress_settings (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sport      public.sport_type not null check (sport in ('running', 'strength_training')),
  level      public.sport_level not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, sport)
);
comment on table public.activity_progress_settings is
  'Niveau déclaré par activité suivie dans Progression (base des objectifs).';
create trigger activity_progress_settings_updated_at before update on public.activity_progress_settings
  for each row execute function private.set_updated_at();
alter table public.activity_progress_settings enable row level security;
revoke all on public.activity_progress_settings from anon, authenticated;
grant select, insert, update, delete on public.activity_progress_settings to authenticated;
create policy "activity_progress_settings: accès du propriétaire"
  on public.activity_progress_settings for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Objectifs de progression par activité
-- -----------------------------------------------------------------------------
create table public.activity_goals (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sport        public.sport_type not null check (sport in ('running', 'strength_training')),
  metric       text not null check (metric in (
                 'race_5k', 'race_10k', 'race_half', 'race_marathon', 'weekly_distance',
                 'exercise_1rm', 'weekly_sessions')),
  exercise_id  uuid references public.exercises (id) on delete cascade,
  -- Secondes (temps de course), mètres (distance par semaine), kg (1RM), séances.
  target_value numeric(10, 2) not null check (target_value > 0),
  target_date  date,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint activity_goals_metric_sport check (
    (sport = 'running' and metric in ('race_5k', 'race_10k', 'race_half', 'race_marathon',
                                      'weekly_distance', 'weekly_sessions'))
    or (sport = 'strength_training' and metric in ('exercise_1rm', 'weekly_sessions'))),
  constraint activity_goals_exercise check ((metric = 'exercise_1rm') = (exercise_id is not null)),
  constraint activity_goals_unique unique nulls not distinct (user_id, sport, metric, exercise_id)
);
comment on table public.activity_goals is
  'Objectifs de progression par activité (onglet Progression, roue crantée).';
comment on column public.activity_goals.target_value is
  'Valeur visée : secondes (temps de course), mètres (distance par semaine), kg (1RM), séances.';
create index activity_goals_user_idx on public.activity_goals (user_id, sport);
create index activity_goals_exercise_idx on public.activity_goals (exercise_id);
create trigger activity_goals_updated_at before update on public.activity_goals
  for each row execute function private.set_updated_at();
alter table public.activity_goals enable row level security;
revoke all on public.activity_goals from anon, authenticated;
grant select, insert, update, delete on public.activity_goals to authenticated;
create policy "activity_goals: accès du propriétaire"
  on public.activity_goals for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('training.activity_goals', '1.0.0',
   'Avancement des objectifs par activité : meilleur temps sur la distance (12 mois), distance et séances par semaine (moyenne sur 28 jours), meilleur 1RM estimé (90 jours).')
on conflict do nothing;
