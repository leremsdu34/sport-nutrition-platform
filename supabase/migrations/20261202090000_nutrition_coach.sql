-- =============================================================================
-- Tandem — migration : coach alimentaire IA (Phase 7 ; cahier § 9 et § 16 ; dossier Phase 0
-- § 12 et § 13)
--   * Conversations et messages du coach : écrits par le serveur seulement (Edge Function
--     coach-nutrition, clé service_role), lus par leur propriétaire.
--   * Propositions du coach (repas, journée type, objectifs, mémoire) : validées et recalculées
--     par le serveur (@tandem/coach-coordination + @tandem/nutrition-engine) avant d'être
--     enregistrées ; rien n'est appliqué sans la décision de l'utilisateur, via
--     decide_coach_proposal. Les chiffres d'une proposition sont ceux du moteur, jamais ceux
--     de Claude.
--   * Mémoire du coach : consultable, modifiable et supprimable par l'utilisateur.
--   * ai_usage : table système (jetons consommés, quotas), sans aucun droit client.
--   * Retrait du consentement « coach IA » : effacement des conversations et de la mémoire.
-- Mêmes conventions que les migrations précédentes.
-- =============================================================================

-- Un objectif peut désormais venir d'une proposition du coach validée par l'utilisateur.
alter table public.nutrition_day_types drop constraint nutrition_day_types_origin_check;
alter table public.nutrition_day_types add constraint nutrition_day_types_origin_check
  check (origin in ('manual', 'engine', 'coach'));
comment on column public.nutrition_day_types.origin is
  'engine : proposition du moteur ; coach : proposition du coach IA (chiffres recalculés par le moteur). Toujours validée par l''utilisateur.';

-- -----------------------------------------------------------------------------
-- Conversations
-- -----------------------------------------------------------------------------
create table public.coach_conversations (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  coach           text not null default 'nutrition' check (coach in ('nutrition', 'sport')),
  title           text check (char_length(title) between 1 and 120),
  created_at      timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);
create index coach_conversations_user_idx on public.coach_conversations (user_id, last_message_at desc);
alter table public.coach_conversations enable row level security;
revoke all on public.coach_conversations from anon, authenticated;
grant select, delete on public.coach_conversations to authenticated;
grant update (title) on public.coach_conversations to authenticated;
create policy "coach_conversations: accès du propriétaire"
  on public.coach_conversations for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Messages. Seul le texte est conservé (pas les données lues par les outils) ; les outils
-- consultés sont listés par leur nom pour la transparence (« Pourquoi ? »).
-- -----------------------------------------------------------------------------
create table public.coach_messages (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  conversation_id uuid not null references public.coach_conversations (id) on delete cascade,
  role            text not null check (role in ('user', 'assistant')),
  content         text not null check (char_length(content) <= 20000),
  status          text not null default 'complete' check (status in ('complete', 'error', 'refused')),
  tools_used      text[] not null default '{}' check (cardinality(tools_used) <= 40),
  -- Contrôle des chiffres (coach.number_check) : nombres absents des résultats d'outils.
  number_check    jsonb check (number_check is null or jsonb_typeof(number_check) = 'object'),
  model           text check (char_length(model) <= 64),
  prompt_version  text check (char_length(prompt_version) <= 32),
  created_at      timestamptz not null default now()
);
create index coach_messages_conversation_idx on public.coach_messages (conversation_id, created_at);
create index coach_messages_user_day_idx on public.coach_messages (user_id, created_at desc);
alter table public.coach_messages enable row level security;
revoke all on public.coach_messages from anon, authenticated;
grant select on public.coach_messages to authenticated;
create policy "coach_messages: lecture du propriétaire"
  on public.coach_messages for select to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Propositions (journal des recommandations et des décisions)
-- -----------------------------------------------------------------------------
create table public.coach_proposals (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  conversation_id  uuid not null references public.coach_conversations (id) on delete cascade,
  message_id       uuid references public.coach_messages (id) on delete set null,
  coach            text not null default 'nutrition' check (coach in ('nutrition', 'sport')),
  kind             text not null check (kind in ('meal', 'day_template', 'target_change', 'memory')),
  status           text not null default 'pending'
                   check (status in ('pending', 'accepted', 'rejected', 'expired')),
  -- Politique de validation (Phase 0 § 12.1) : rien de significatif n'est automatique.
  validation_level text not null check (validation_level in ('confirm', 'confirm_explicit')),
  title            text not null check (char_length(title) between 1 and 120),
  rationale        text check (char_length(rationale) <= 2000),
  -- Contenu validé et normalisé par le serveur (identifiants d'aliments, grammes, objectifs).
  payload          jsonb not null check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 16384),
  -- Résultats du moteur (totaux, contrôles) affichés sur la carte : jamais des chiffres de Claude.
  computed         jsonb not null default '{}'::jsonb
                   check (jsonb_typeof(computed) = 'object' and pg_column_size(computed) <= 32768),
  algorithms       text[] not null default '{}' check (cardinality(algorithms) <= 20),
  applied_ref      jsonb,
  created_at       timestamptz not null default now(),
  decided_at       timestamptz,
  check ((status = 'pending') = (decided_at is null) or status = 'expired')
);
create index coach_proposals_user_idx on public.coach_proposals (user_id, status, created_at desc);
create index coach_proposals_conversation_idx on public.coach_proposals (conversation_id, created_at);
alter table public.coach_proposals enable row level security;
revoke all on public.coach_proposals from anon, authenticated;
grant select on public.coach_proposals to authenticated;
create policy "coach_proposals: lecture du propriétaire"
  on public.coach_proposals for select to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Mémoire du coach (cahier § 16.3 ; Phase 0 § 13.5) : courte, structurée, à la main de
-- l'utilisateur. Le coach ne l'écrit pas : il propose, l'utilisateur accepte.
-- -----------------------------------------------------------------------------
create table public.coach_memory_items (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category    text not null check (category in ('goals', 'preferences', 'constraints', 'habits',
                                                'decisions', 'communication')),
  content     text not null check (char_length(content) between 1 and 500),
  source      text not null default 'user' check (source in ('user', 'coach')),
  proposal_id uuid references public.coach_proposals (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index coach_memory_items_user_idx on public.coach_memory_items (user_id, category, updated_at desc);
create trigger coach_memory_items_updated_at before update on public.coach_memory_items
  for each row execute function private.set_updated_at();

-- Au plus 100 éléments : la mémoire reste un résumé utile, pas un journal.
create function private.limit_coach_memory()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.coach_memory_items where user_id = new.user_id) >= 100 then
    raise exception 'mémoire du coach pleine (100 éléments)' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger coach_memory_items_limit before insert on public.coach_memory_items
  for each row execute function private.limit_coach_memory();

alter table public.coach_memory_items enable row level security;
revoke all on public.coach_memory_items from anon, authenticated;
grant select, delete on public.coach_memory_items to authenticated;
grant insert (category, content) on public.coach_memory_items to authenticated;
grant update (category, content) on public.coach_memory_items to authenticated;
create policy "coach_memory_items: accès du propriétaire"
  on public.coach_memory_items for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
-- source et proposal_id ne sont pas dans les droits d'écriture du client : un ajout manuel est
-- toujours « user », seul decide_coach_proposal enregistre un élément proposé par le coach.

-- -----------------------------------------------------------------------------
-- Consommation de l'API Claude : table système (quotas, coupe-circuit, coûts).
-- -----------------------------------------------------------------------------
create table public.ai_usage (
  id                    bigint generated always as identity primary key,
  user_id               uuid references auth.users (id) on delete cascade,
  conversation_id       uuid references public.coach_conversations (id) on delete set null,
  coach                 text not null check (coach in ('nutrition', 'sport')),
  model                 text not null check (char_length(model) <= 64),
  prompt_version        text not null check (char_length(prompt_version) <= 32),
  requests              smallint not null default 1 check (requests between 0 and 100),
  input_tokens          integer not null default 0 check (input_tokens >= 0),
  output_tokens         integer not null default 0 check (output_tokens >= 0),
  cache_read_tokens     integer not null default 0 check (cache_read_tokens >= 0),
  cache_creation_tokens integer not null default 0 check (cache_creation_tokens >= 0),
  outcome               text not null check (outcome in ('complete', 'error', 'refused', 'limit')),
  created_at            timestamptz not null default now()
);
create index ai_usage_user_idx on public.ai_usage (user_id, created_at desc);
create index ai_usage_day_idx on public.ai_usage (created_at);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Décision de l'utilisateur sur une proposition : seule voie d'application.
-- security definer : la proposition et les écritures sont limitées à auth.uid(), et les
-- déclencheurs existants (références d'aliments, de recettes, historique des objectifs)
-- s'appliquent comme pour une saisie manuelle.
-- -----------------------------------------------------------------------------
create function public.decide_coach_proposal(
  p_id uuid,
  p_decision text,
  p_explicit boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  p public.coach_proposals;
  v jsonb;
  item jsonb;
  meal jsonb;
  day_id uuid;
  template_id uuid;
  memory_id uuid;
  pos smallint;
  applied jsonb := '{}'::jsonb;
  n integer := 0;
begin
  if uid is null then
    raise exception 'authentification requise' using errcode = 'insufficient_privilege';
  end if;
  if p_decision not in ('accept', 'reject') then
    raise exception 'décision inconnue' using errcode = 'invalid_parameter_value';
  end if;
  select * into p from public.coach_proposals where id = p_id and user_id = uid for update;
  if not found then
    raise exception 'proposition introuvable' using errcode = 'no_data_found';
  end if;
  if p.status <> 'pending' then
    raise exception 'proposition déjà traitée' using errcode = 'object_not_in_prerequisite_state';
  end if;

  if p_decision = 'reject' then
    update public.coach_proposals set status = 'rejected', decided_at = now() where id = p.id;
    insert into public.domain_events (user_id, event_type, aggregate_type, aggregate_id, payload)
    values (uid, 'coach.proposal_decided', 'coach_proposal', p.id::text,
            jsonb_build_object('kind', p.kind, 'decision', 'rejected'));
    return jsonb_build_object('status', 'rejected');
  end if;

  if p.validation_level = 'confirm_explicit' and not coalesce(p_explicit, false) then
    raise exception 'confirmation explicite requise' using errcode = 'insufficient_privilege';
  end if;

  v := p.payload;
  if p.kind = 'meal' then
    -- Repas prévu à une date : il s'ajoute au plan, l'utilisateur le note s'il le mange.
    insert into public.nutrition_plan_days (user_id, local_date)
    values (uid, (v ->> 'date')::date)
    on conflict (user_id, local_date) do nothing;
    select id into day_id from public.nutrition_plan_days where user_id = uid and local_date = (v ->> 'date')::date;
    select coalesce(max(position), 0) into pos from public.nutrition_plan_items where plan_day_id = day_id;
    for item in select * from jsonb_array_elements(v -> 'items') loop
      pos := pos + 1;
      insert into public.nutrition_plan_items (user_id, plan_day_id, meal_slot, meal_label, food_item_id,
                                               recipe_id, quantity, unit, grams, position)
      values (uid, day_id, v ->> 'meal_slot', nullif(v ->> 'meal_label', ''),
              (item ->> 'food_item_id')::uuid, (item ->> 'recipe_id')::uuid,
              (item ->> 'grams')::numeric, 'g', (item ->> 'grams')::numeric, pos);
      n := n + 1;
    end loop;
    applied := jsonb_build_object('plan_day_id', day_id, 'items', n);

  elsif p.kind = 'day_template' then
    insert into public.nutrition_templates (user_id, kind, name, category, notes)
    values (uid, 'day', v ->> 'name', v ->> 'category', nullif(v ->> 'notes', ''))
    returning id into template_id;
    pos := 0;
    for meal in select * from jsonb_array_elements(v -> 'meals') loop
      for item in select * from jsonb_array_elements(meal -> 'items') loop
        pos := pos + 1;
        insert into public.nutrition_template_items (user_id, template_id, meal_slot, meal_label,
                                                     food_item_id, recipe_id, quantity, unit, grams, position)
        values (uid, template_id, meal ->> 'meal_slot', nullif(meal ->> 'meal_label', ''),
                (item ->> 'food_item_id')::uuid, (item ->> 'recipe_id')::uuid,
                (item ->> 'grams')::numeric, 'g', (item ->> 'grams')::numeric, pos);
      end loop;
    end loop;
    applied := jsonb_build_object('template_id', template_id, 'items', pos);

  elsif p.kind = 'target_change' then
    -- Refus si les objectifs ont changé depuis la proposition : on ne réécrit pas une
    -- modification plus récente de l'utilisateur.
    update public.nutrition_day_types d set
      energy_kcal = case when v -> 'targets' ? 'energy_kcal' then (v -> 'targets' ->> 'energy_kcal')::integer else d.energy_kcal end,
      protein_g   = case when v -> 'targets' ? 'protein_g' then (v -> 'targets' ->> 'protein_g')::numeric else d.protein_g end,
      carbs_g     = case when v -> 'targets' ? 'carbs_g' then (v -> 'targets' ->> 'carbs_g')::numeric else d.carbs_g end,
      fat_g       = case when v -> 'targets' ? 'fat_g' then (v -> 'targets' ->> 'fat_g')::numeric else d.fat_g end,
      fiber_g     = case when v -> 'targets' ? 'fiber_g' then (v -> 'targets' ->> 'fiber_g')::numeric else d.fiber_g end,
      origin = 'coach',
      algorithm_version = left(v ->> 'algorithm_version', 64),
      rationale = left(p.rationale, 2000)
    where d.id = (v ->> 'day_type_id')::uuid and d.user_id = uid
      and d.updated_at <= (v ->> 'base_updated_at')::timestamptz;
    if not found then
      raise exception 'objectifs modifiés depuis la proposition' using errcode = 'serialization_failure';
    end if;
    applied := jsonb_build_object('day_type_id', v ->> 'day_type_id');

  elsif p.kind = 'memory' then
    if v ? 'replaces_id' and (v ->> 'replaces_id') is not null then
      delete from public.coach_memory_items where id = (v ->> 'replaces_id')::uuid and user_id = uid;
    end if;
    insert into public.coach_memory_items (user_id, category, content, source, proposal_id)
    values (uid, v ->> 'category', v ->> 'content', 'coach', p.id)
    returning id into memory_id;
    applied := jsonb_build_object('memory_id', memory_id);
  end if;

  update public.coach_proposals
  set status = 'accepted', decided_at = now(), applied_ref = applied
  where id = p.id;
  insert into public.domain_events (user_id, event_type, aggregate_type, aggregate_id, payload)
  values (uid, 'coach.proposal_decided', 'coach_proposal', p.id::text,
          jsonb_build_object('kind', p.kind, 'decision', 'accepted'));
  return jsonb_build_object('status', 'accepted', 'applied', applied);
end;
$$;
revoke all on function public.decide_coach_proposal(uuid, text, boolean) from public, anon;
grant execute on function public.decide_coach_proposal(uuid, text, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- Retrait du consentement « coach IA » : arrêt du traitement et effacement (RGPD art. 7.3).
-- Les repas, modèles et objectifs déjà acceptés restent : ce sont les données de l'utilisateur.
-- -----------------------------------------------------------------------------
create function private.erase_coach_data_on_withdrawal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.coach_conversations where user_id = new.user_id;
  delete from public.coach_memory_items where user_id = new.user_id;
  insert into public.audit_logs (user_id, actor, action, target)
  values (new.user_id, 'system', 'ai_coach.erased', 'consent_withdrawal');
  return null;
end;
$$;
create trigger user_consents_ai_coach_withdrawal after insert on public.user_consents
  for each row when (new.consent_type = 'ai_coach' and not new.granted)
  execute function private.erase_coach_data_on_withdrawal();

-- -----------------------------------------------------------------------------
-- Versions (prompt, contrôles) : tracées comme les algorithmes des moteurs.
-- -----------------------------------------------------------------------------
insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.nutrition_prompt', '1.0.0',
   'Prompt système du coach alimentaire (ai-engine/prompts) : chiffres uniquement issus des outils, données manquantes signalées, mesuré / estimé / recommandation distingués, pas de diagnostic, orientation vers un professionnel.'),
  ('coach.proposal_validation', '1.0.0',
   'Validation des propositions du coach : schéma, recalcul par le moteur nutritionnel, allergies et exclusions, plancher énergétique, pas de restriction automatique ni de compensation.'),
  ('coach.number_check', '1.0.0',
   'Contrôle de sortie : tout nombre du texte du coach doit figurer dans un résultat d''outil ou dans le message de l''utilisateur, sinon la réponse est reformulée.');
