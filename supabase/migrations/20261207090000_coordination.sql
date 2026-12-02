-- =============================================================================
-- Tandem — migration : moteur de coordination et journal de décisions (Phase 8 ;
-- cahier § 10 ; dossier Phase 0 § 12)
--   * coordination_alerts : contradictions entre le programme sportif et le plan
--     nutritionnel (ou l'état du jour) détectées par @tandem/coach-coordination
--     (coordination.cross_check). Écrites par l'Edge Function « coordination » (clé serveur),
--     jamais par l'app. Chaque alerte garde ses raisons, la version du moteur, l'empreinte de
--     ses entrées et les données utilisées : avec coach_proposals, c'est le journal des
--     recommandations et des décisions.
--   * decide_coordination_alert : seule voie d'application. Accepter une alerte « type de
--     journée » change le type de la date, en une transaction, sans écraser un plan modifié
--     depuis (40001). Une alerte « demander au coach » n'applique rien : elle se range.
--   * domain_events : l'Edge Function marque traités les événements qu'elle a lus.
-- =============================================================================

create table public.coordination_alerts (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  local_date   date not null,
  rule         text not null check (rule ~ '^[a-z_]{3,48}$'),
  severity     text not null check (severity in ('info', 'warning')),
  -- Coach concerné (propriétaire du domaine à ajuster).
  owner        text not null check (owner in ('sport', 'nutrition')),
  title        text not null check (char_length(title) between 1 and 160),
  reasons      text[] not null default '{}' check (cardinality(reasons) <= 12),
  -- Action proposée : {"kind": "set_day_type", ...} ou {"kind": "ask_coach", ...}, ou null.
  suggestion   jsonb check (suggestion is null or (jsonb_typeof(suggestion) = 'object'
                                                   and pg_column_size(suggestion) <= 2048)),
  -- Données utilisées (séances, plan du jour, état du jour) : traçabilité de la décision.
  data_used    jsonb not null default '{}'::jsonb
               check (jsonb_typeof(data_used) = 'object' and pg_column_size(data_used) <= 8192),
  algorithms   text[] not null default '{}' check (cardinality(algorithms) <= 10),
  inputs_hash  text not null check (char_length(inputs_hash) <= 128),
  -- open : à traiter ; accepted / dismissed : décision de l'utilisateur ;
  -- resolved : la contradiction a disparu d'elle-même ; expired : date passée sans décision.
  status       text not null default 'open'
               check (status in ('open', 'accepted', 'dismissed', 'resolved', 'expired')),
  applied_ref  jsonb,
  created_at   timestamptz not null default now(),
  decided_at   timestamptz,
  check ((status = 'open') = (decided_at is null))
);
comment on table public.coordination_alerts is
  'Recommandations du moteur de coordination (sport ↔ nutrition) et décisions de l''utilisateur.';
-- Une même contradiction (date, règle, entrées) n'est journalisée qu'une fois : refusée, elle
-- ne revient que si ses entrées changent.
create unique index coordination_alerts_identity_key
  on public.coordination_alerts (user_id, local_date, rule, inputs_hash);
create index coordination_alerts_user_idx
  on public.coordination_alerts (user_id, status, local_date);
create index coordination_alerts_journal_idx
  on public.coordination_alerts (user_id, created_at desc);
alter table public.coordination_alerts enable row level security;
revoke all on public.coordination_alerts from anon, authenticated;
grant select on public.coordination_alerts to authenticated;
create policy "coordination_alerts: lecture du propriétaire"
  on public.coordination_alerts for select to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Décision de l'utilisateur
-- -----------------------------------------------------------------------------
create function public.decide_coordination_alert(p_id uuid, p_decision text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  a public.coordination_alerts;
  s jsonb;
  day_type uuid;
  plan public.nutrition_plan_days;
  applied jsonb := null;
begin
  if uid is null then
    raise exception 'authentification requise' using errcode = 'insufficient_privilege';
  end if;
  if p_decision not in ('accept', 'dismiss') then
    raise exception 'décision inconnue' using errcode = 'invalid_parameter_value';
  end if;
  select * into a from public.coordination_alerts where id = p_id and user_id = uid for update;
  if not found then
    raise exception 'alerte introuvable' using errcode = 'no_data_found';
  end if;
  if a.status <> 'open' then
    raise exception 'alerte déjà traitée' using errcode = 'object_not_in_prerequisite_state';
  end if;

  s := a.suggestion;
  if p_decision = 'accept' and s ->> 'kind' = 'set_day_type' then
    if a.local_date < (now() at time zone 'utc')::date - 1 then
      raise exception 'date passée' using errcode = 'object_not_in_prerequisite_state';
    end if;
    day_type := (s ->> 'day_type_id')::uuid;
    if not exists (select 1 from public.nutrition_day_types d where d.id = day_type and d.user_id = uid) then
      raise exception 'type de journée introuvable' using errcode = 'foreign_key_violation';
    end if;
    select * into plan from public.nutrition_plan_days
      where user_id = uid and local_date = a.local_date for update;
    -- Le plan a changé depuis l'alerte : on n'écrase pas un choix plus récent.
    if not found or (s ? 'plan_updated_at'
                     and plan.updated_at > (s ->> 'plan_updated_at')::timestamptz) then
      raise exception 'le plan de cette journée a changé depuis' using errcode = 'serialization_failure';
    end if;
    update public.nutrition_plan_days set day_type_id = day_type where id = plan.id;
    applied := jsonb_build_object('plan_day_id', plan.id, 'day_type_id', day_type,
                                  'previous_day_type_id', plan.day_type_id);
  end if;

  update public.coordination_alerts
     set status = case when p_decision = 'accept' then 'accepted' else 'dismissed' end,
         decided_at = now(),
         applied_ref = applied
   where id = a.id;
  insert into public.domain_events (user_id, event_type, aggregate_type, aggregate_id, payload)
  values (uid, 'coordination.alert_decided', 'coordination_alert', a.id::text,
          jsonb_build_object('rule', a.rule, 'decision', p_decision, 'applied', applied is not null));
  return jsonb_build_object('status', case when p_decision = 'accept' then 'accepted' else 'dismissed' end,
                            'applied', applied);
end;
$$;
revoke all on function public.decide_coordination_alert(uuid, text) from public, anon;
grant execute on function public.decide_coordination_alert(uuid, text) to authenticated;

-- coordination.goal_coherence (Phase 3) n'avait pas été déclarée : rattrapage.
insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coordination.goal_coherence', '1.0.0',
   'Cohérence des objectifs du profil : objectifs contradictoires signalés (ex. perte de poids et prise de masse), sans blocage.'),
  ('coordination.cross_check', '1.0.0',
   'Contrôle croisé du programme sportif et du plan nutritionnel sur 7 jours : séance intense ou longue un jour prévu à glucides bas, type « repos » un jour de séance, séance intense prévue alors que l''état du jour est « à ménager » ou « à surveiller ». Ne propose jamais de baisser un apport ; toute action passe par la décision de l''utilisateur.'),
  ('coach.training_validation', '1.1.0',
   'Version 1.0.0 complétée par la coordination : une séance intense ou longue placée un jour prévu à glucides bas est signalée (avertissement), avec le type de journée concerné.');
