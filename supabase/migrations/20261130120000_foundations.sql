-- =============================================================================
-- Tandem — migration 0001 : fondations
-- Conventions (Phase 0 § 5) :
--   * toute table de données utilisateur porte user_id → auth.users on delete cascade
--   * RLS activée sur TOUTES les tables, politique user_id = (select auth.uid())
--   * tables système sans aucune politique : inaccessibles au client
--   * unités SI, timestamptz en UTC
-- Les tables métier (sport, nutrition, corps, coach) arrivent dans les phases suivantes.
-- =============================================================================

create extension if not exists pg_trgm with schema extensions;

-- Schéma non exposé par l'API pour les fonctions internes.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Types de traçabilité (miroir de packages/domain/src/traceability.ts)
-- -----------------------------------------------------------------------------
create type public.source_type as enum (
  'manual', 'healthkit', 'health_connect', 'garmin', 'strava',
  'file_import', 'ai_estimate', 'computed'
);
create type public.data_quality as enum ('measured', 'estimated', 'declared');
create type public.validation_status as enum ('pending', 'validated', 'rejected');
create type public.consent_type as enum (
  'terms', 'privacy_policy', 'health_data', 'ai_coach', 'photos',
  'integration_healthkit', 'integration_health_connect',
  'integration_garmin', 'integration_strava'
);

-- -----------------------------------------------------------------------------
-- Fonctions utilitaires
-- -----------------------------------------------------------------------------
create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create function private.forbid_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'table % is append-only', tg_table_name
    using errcode = 'insufficient_privilege';
end;
$$;

-- -----------------------------------------------------------------------------
-- Référentiel : versions d'algorithmes (lecture pour tous les connectés)
-- -----------------------------------------------------------------------------
create table public.algorithm_versions (
  algorithm_id  text not null check (algorithm_id ~ '^[a-z_]+(\.[a-z_]+)+$'),
  version       text not null check (version ~ '^\d+\.\d+\.\d+$'),
  description   text not null,
  released_at   timestamptz not null default now(),
  deprecated_at timestamptz,
  primary key (algorithm_id, version)
);
alter table public.algorithm_versions enable row level security;
revoke all on public.algorithm_versions from anon, authenticated;
grant select on public.algorithm_versions to authenticated;
create policy "algorithm_versions: lecture"
  on public.algorithm_versions for select to authenticated using (true);

-- -----------------------------------------------------------------------------
-- Profil (1-1 avec auth.users, créé automatiquement)
-- -----------------------------------------------------------------------------
create table public.user_profiles (
  user_id                 uuid primary key references auth.users (id) on delete cascade,
  display_name            text check (char_length(display_name) between 1 and 60),
  birth_date              date check (birth_date >= date '1900-01-01'),
  height_m                numeric(4, 3) check (height_m between 0.5 and 2.6),
  biological_sex          text check (biological_sex in ('female', 'male')),
  timezone                text not null default 'Europe/Paris',
  onboarding_completed_at timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
comment on column public.user_profiles.biological_sex is
  'Facultatif ; utilisé seulement par les calculs physiologiques qui en dépendent.';
create trigger user_profiles_updated_at before update on public.user_profiles
  for each row execute function private.set_updated_at();
alter table public.user_profiles enable row level security;
revoke all on public.user_profiles from anon, authenticated;
grant select, update on public.user_profiles to authenticated;
create policy "user_profiles: lecture du propriétaire"
  on public.user_profiles for select to authenticated
  using (user_id = (select auth.uid()));
create policy "user_profiles: modification du propriétaire"
  on public.user_profiles for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Préférences (1-1, créées automatiquement)
-- -----------------------------------------------------------------------------
create table public.user_preferences (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  unit_system   text not null default 'metric' check (unit_system in ('metric', 'imperial')),
  locale        text not null default 'fr-FR',
  coach_tone    text not null default 'tu' check (coach_tone in ('tu', 'vous')),
  theme         text not null default 'system' check (theme in ('system', 'light', 'dark')),
  reduce_motion boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger user_preferences_updated_at before update on public.user_preferences
  for each row execute function private.set_updated_at();
alter table public.user_preferences enable row level security;
revoke all on public.user_preferences from anon, authenticated;
grant select, update on public.user_preferences to authenticated;
create policy "user_preferences: lecture du propriétaire"
  on public.user_preferences for select to authenticated
  using (user_id = (select auth.uid()));
create policy "user_preferences: modification du propriétaire"
  on public.user_preferences for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Consentements : historique append-only (preuve RGPD art. 7 et 9)
-- -----------------------------------------------------------------------------
create table public.user_consents (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  consent_type     public.consent_type not null,
  document_version text not null check (char_length(document_version) between 1 and 32),
  granted          boolean not null,
  recorded_at      timestamptz not null default now(),
  user_agent       text check (char_length(user_agent) <= 256)
);
create index user_consents_lookup_idx
  on public.user_consents (user_id, consent_type, recorded_at desc);
create trigger user_consents_append_only before update or delete on public.user_consents
  for each row when (pg_trigger_depth() = 0)
  execute function private.forbid_mutation();
alter table public.user_consents enable row level security;
revoke all on public.user_consents from anon, authenticated;
grant select on public.user_consents to authenticated;
grant insert (consent_type, document_version, granted, user_agent)
  on public.user_consents to authenticated;
create policy "user_consents: lecture du propriétaire"
  on public.user_consents for select to authenticated
  using (user_id = (select auth.uid()));
create policy "user_consents: ajout par le propriétaire"
  on public.user_consents for insert to authenticated
  with check (user_id = (select auth.uid()));

-- État courant de chaque consentement (dernière décision).
create view public.user_consents_current
with (security_invoker = true) as
select distinct on (user_id, consent_type)
  user_id, consent_type, document_version, granted, recorded_at
from public.user_consents
order by user_id, consent_type, recorded_at desc;
revoke all on public.user_consents_current from anon, authenticated;
grant select on public.user_consents_current to authenticated;

-- -----------------------------------------------------------------------------
-- Sources de données de l'utilisateur (priorité par type de métrique)
-- -----------------------------------------------------------------------------
create table public.data_sources (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source_type       public.source_type not null,
  label             text not null check (char_length(label) between 1 and 80),
  metric_priorities jsonb not null default '{}'::jsonb
                    check (jsonb_typeof(metric_priorities) = 'object'),
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (user_id, source_type, label)
);
create trigger data_sources_updated_at before update on public.data_sources
  for each row execute function private.set_updated_at();
alter table public.data_sources enable row level security;
revoke all on public.data_sources from anon, authenticated;
grant select, insert, update, delete on public.data_sources to authenticated;
create policy "data_sources: accès du propriétaire"
  on public.data_sources for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Demandes RGPD (export, suppression) : traitées par une Edge Function
-- -----------------------------------------------------------------------------
create table public.privacy_requests (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind         text not null check (kind in ('export', 'delete')),
  status       text not null default 'pending'
               check (status in ('pending', 'processing', 'completed', 'failed')),
  requested_at timestamptz not null default now(),
  completed_at timestamptz
);
create index privacy_requests_user_idx on public.privacy_requests (user_id, requested_at desc);
alter table public.privacy_requests enable row level security;
revoke all on public.privacy_requests from anon, authenticated;
grant select on public.privacy_requests to authenticated;
grant insert (kind) on public.privacy_requests to authenticated;
create policy "privacy_requests: lecture du propriétaire"
  on public.privacy_requests for select to authenticated
  using (user_id = (select auth.uid()));
create policy "privacy_requests: demande par le propriétaire"
  on public.privacy_requests for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending');

-- -----------------------------------------------------------------------------
-- Tables système : RLS activée, AUCUNE politique, aucun droit client
-- -----------------------------------------------------------------------------
create table public.domain_events (
  id             bigint generated always as identity primary key,
  user_id        uuid references auth.users (id) on delete cascade,
  event_type     text not null check (event_type ~ '^[a-z_]+(\.[a-z_]+)+$'),
  aggregate_type text,
  aggregate_id   text,
  payload        jsonb not null default '{}'::jsonb,
  occurred_at    timestamptz not null default now(),
  processed_at   timestamptz,
  attempts       integer not null default 0,
  last_error     text
);
create index domain_events_pending_idx on public.domain_events (occurred_at)
  where processed_at is null;
alter table public.domain_events enable row level security;
revoke all on public.domain_events from anon, authenticated;

create table public.audit_logs (
  id         bigint generated always as identity primary key,
  user_id    uuid references auth.users (id) on delete set null,
  actor      text not null,
  action     text not null,
  target     text,
  metadata   jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_user_idx on public.audit_logs (user_id, created_at desc);
-- Append-only, sauf la mise à null de user_id déclenchée par la suppression du compte.
create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row when (pg_trigger_depth() = 0)
  execute function private.forbid_mutation();
alter table public.audit_logs enable row level security;
revoke all on public.audit_logs from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Création automatique du profil et des préférences à l'inscription
-- -----------------------------------------------------------------------------
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_profiles (user_id) values (new.id);
  insert into public.user_preferences (user_id) values (new.id);
  insert into public.domain_events (user_id, event_type, aggregate_type, aggregate_id)
    values (new.id, 'user.created', 'user', new.id::text);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();
