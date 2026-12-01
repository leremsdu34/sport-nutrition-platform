-- =============================================================================
-- Tandem — migration : coach sportif IA (cahier § 9 et § 16 ; dossier Phase 0 § 12)
--   * Nouveau type de proposition « training_change » : créations, modifications (dont
--     déplacements) et annulations de séances prévues, y compris un bloc de plusieurs
--     semaines. Validée par le serveur (@tandem/coach-coordination avec les moteurs
--     d'entraînement et de récupération) avant d'être enregistrée, appliquée seulement par la
--     décision de l'utilisateur (decide_coach_proposal), en une transaction, sans écraser une
--     séance modifiée depuis.
--   * Versions du prompt du coach sportif et des contrôles de programme.
-- Mêmes conventions que les migrations précédentes.
-- =============================================================================

alter table public.coach_proposals drop constraint coach_proposals_kind_check;
alter table public.coach_proposals add constraint coach_proposals_kind_check
  check (kind in ('meal', 'day_template', 'target_change', 'memory', 'training_change'));

-- -----------------------------------------------------------------------------
-- Décision de l'utilisateur : même fonction, avec l'application d'un changement de programme.
-- -----------------------------------------------------------------------------
create or replace function public.decide_coach_proposal(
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
  c jsonb;
  series uuid;
  new_id uuid;
  created jsonb := '[]'::jsonb;
  n_updated integer := 0;
  n_cancelled integer := 0;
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

  elsif p.kind = 'training_change' then
    -- Tout ou rien (une seule transaction) : une séance modifiée, réalisée ou annulée depuis
    -- la proposition annule l'ensemble, on ne réécrit pas un changement plus récent.
    for item in select * from jsonb_array_elements(coalesce(v -> 'cancels', '[]'::jsonb)) loop
      update public.planned_sessions set status = 'cancelled'
      where id = (item ->> 'id')::uuid and user_id = uid and status = 'planned'
        and updated_at <= (item ->> 'base_updated_at')::timestamptz;
      if not found then
        raise exception 'programme modifié depuis la proposition' using errcode = 'serialization_failure';
      end if;
      n_cancelled := n_cancelled + 1;
    end loop;
    for item in select * from jsonb_array_elements(coalesce(v -> 'updates', '[]'::jsonb)) loop
      c := item -> 'changes';
      update public.planned_sessions s set
        sport = case when c ? 'sport' then (c ->> 'sport')::public.sport_type else s.sport end,
        title = case when c ? 'title' then c ->> 'title' else s.title end,
        scheduled_on = case when c ? 'scheduled_on' then (c ->> 'scheduled_on')::date else s.scheduled_on end,
        start_time = case when c ? 'start_time' then (c ->> 'start_time')::time else s.start_time end,
        planned_duration_min = case when c ? 'planned_duration_min'
          then (c ->> 'planned_duration_min')::smallint else s.planned_duration_min end,
        planned_distance_m = case when c ? 'planned_distance_m'
          then (c ->> 'planned_distance_m')::numeric else s.planned_distance_m end,
        target_rpe = case when c ? 'target_rpe' then (c ->> 'target_rpe')::smallint else s.target_rpe end,
        running_type = case when c ? 'running_type'
          then (c ->> 'running_type')::public.running_session_type else s.running_type end,
        strength_format = case when c ? 'strength_format'
          then (c ->> 'strength_format')::public.strength_format else s.strength_format end,
        tennis_type = case when c ? 'tennis_type'
          then (c ->> 'tennis_type')::public.tennis_session_type else s.tennis_type end,
        structure = case when c ? 'structure' then c -> 'structure' else s.structure end,
        notes = case when c ? 'notes' then c ->> 'notes' else s.notes end
      where s.id = (item ->> 'id')::uuid and s.user_id = uid and s.status = 'planned'
        and s.updated_at <= (item ->> 'base_updated_at')::timestamptz;
      if not found then
        raise exception 'programme modifié depuis la proposition' using errcode = 'serialization_failure';
      end if;
      n_updated := n_updated + 1;
    end loop;
    if coalesce((v ->> 'block')::boolean, false) then
      series := gen_random_uuid();
    end if;
    for item in select * from jsonb_array_elements(coalesce(v -> 'creates', '[]'::jsonb)) loop
      insert into public.planned_sessions (user_id, sport, title, scheduled_on, start_time,
                                           planned_duration_min, planned_distance_m, target_rpe,
                                           running_type, strength_format, tennis_type, structure,
                                           notes, series_id)
      values (uid, (item ->> 'sport')::public.sport_type, item ->> 'title',
              (item ->> 'scheduled_on')::date, (item ->> 'start_time')::time,
              (item ->> 'planned_duration_min')::smallint, (item ->> 'planned_distance_m')::numeric,
              (item ->> 'target_rpe')::smallint,
              (item ->> 'running_type')::public.running_session_type,
              (item ->> 'strength_format')::public.strength_format,
              (item ->> 'tennis_type')::public.tennis_session_type,
              coalesce(item -> 'structure', '[]'::jsonb), item ->> 'notes', series)
      returning id into new_id;
      created := created || to_jsonb(new_id);
    end loop;
    applied := jsonb_build_object('created', created, 'updated', n_updated,
                                  'cancelled', n_cancelled, 'series_id', series);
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

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.sport_prompt', '1.0.0',
   'Prompt système du coach sportif : chiffres uniquement issus des outils (moteurs d''entraînement et de récupération), progressivité de la charge, état du jour respecté, pas de diagnostic, orientation vers un professionnel en cas de douleur.'),
  ('coach.training_validation', '1.0.0',
   'Validation des changements de programme proposés par le coach : schéma des séances, dates (pas de passé, 12 semaines au plus), exercices connus, charge prévue (durée × effort) comparée à la charge réalisée récente selon la sensibilité de l''utilisateur, état du jour « à ménager » respecté, séances intenses rapprochées signalées.');
