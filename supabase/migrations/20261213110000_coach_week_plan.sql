-- =============================================================================
-- Tandem — migration : programmer la semaine avec le coach sportif
--   * Une carte « modification du programme » (training_change) peut aussi inscrire le type
--     de journée (HIGH / MODERATE / LOW) de chaque date : séances et types de journée sont
--     appliqués ensemble par decide_coach_proposal, en une transaction, sans écraser un type
--     changé depuis la proposition. Les types sont contrôlés par le serveur
--     (@tandem/coach-coordination/training-proposals.ts) : types de l'utilisateur, pas de
--     glucides bas un jour de séance intense ou longue.
--   * Versions du contrôle des programmes et du prompt du coach sportif.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Décision de l'utilisateur : même fonction, avec les types de journée d'un programme.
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
  pd public.nutrition_plan_days;
  plan_days jsonb := '[]'::jsonb;
  n_items integer := 0;
  current_ids text[];
  base_ids text[];
  n_day_types integer := 0;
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
    -- Types de journée programmés avec les séances : inscrits au plan alimentaire. Un jour dont
    -- le type a changé depuis la proposition annule l'ensemble (les repas prévus ne comptent pas).
    for item in select * from jsonb_array_elements(coalesce(v -> 'day_types', '[]'::jsonb)) loop
      select * into pd from public.nutrition_plan_days
      where user_id = uid and local_date = (item ->> 'date')::date
      for update;
      if found then
        if pd.day_type_id is distinct from (item ->> 'base_day_type_id')::uuid then
          raise exception 'plan alimentaire modifié depuis la proposition' using errcode = 'serialization_failure';
        end if;
        update public.nutrition_plan_days set day_type_id = (item ->> 'day_type_id')::uuid
        where id = pd.id;
      else
        if (item ->> 'base_day_type_id') is not null then
          raise exception 'plan alimentaire modifié depuis la proposition' using errcode = 'serialization_failure';
        end if;
        insert into public.nutrition_plan_days (user_id, local_date, day_type_id)
        values (uid, (item ->> 'date')::date, (item ->> 'day_type_id')::uuid);
      end if;
      n_day_types := n_day_types + 1;
    end loop;
    applied := jsonb_build_object('created', created, 'updated', n_updated,
                                  'cancelled', n_cancelled, 'series_id', series,
                                  'day_types', n_day_types);

  elsif p.kind = 'nutrition_plan' then
    -- Plan alimentaire daté : tout ou rien (une seule transaction). Un jour dont le plan a
    -- changé depuis la proposition (type, note, repas remplacés) annule l'ensemble.
    for item in select * from jsonb_array_elements(coalesce(v -> 'days', '[]'::jsonb)) loop
      select * into pd from public.nutrition_plan_days
      where user_id = uid and local_date = (item ->> 'date')::date
      for update;
      if found then
        if (item ->> 'base_updated_at') is null
           or pd.updated_at > (item ->> 'base_updated_at')::timestamptz then
          raise exception 'plan modifié depuis la proposition' using errcode = 'serialization_failure';
        end if;
        if coalesce((item ->> 'replace_meals')::boolean, false) then
          select coalesce(array_agg(i.id::text order by i.id::text), '{}') into current_ids
          from public.nutrition_plan_items i where i.plan_day_id = pd.id;
          select coalesce(array_agg(x order by x), '{}') into base_ids
          from jsonb_array_elements_text(coalesce(item -> 'base_item_ids', '[]'::jsonb)) x;
          if current_ids is distinct from base_ids then
            raise exception 'plan modifié depuis la proposition' using errcode = 'serialization_failure';
          end if;
          delete from public.nutrition_plan_items where plan_day_id = pd.id;
        end if;
        update public.nutrition_plan_days d set
          day_type_id = coalesce((item ->> 'day_type_id')::uuid, d.day_type_id),
          template_id = coalesce((item ->> 'template_id')::uuid, d.template_id),
          notes = coalesce(item ->> 'notes', d.notes)
        where d.id = pd.id;
        day_id := pd.id;
      else
        if (item ->> 'base_updated_at') is not null then
          raise exception 'plan modifié depuis la proposition' using errcode = 'serialization_failure';
        end if;
        insert into public.nutrition_plan_days (user_id, local_date, day_type_id, template_id, notes)
        values (uid, (item ->> 'date')::date, (item ->> 'day_type_id')::uuid,
                (item ->> 'template_id')::uuid, item ->> 'notes')
        returning id into day_id;
      end if;
      select coalesce(max(position), 0) into pos from public.nutrition_plan_items where plan_day_id = day_id;
      for meal in select * from jsonb_array_elements(coalesce(item -> 'meals', '[]'::jsonb)) loop
        for c in select * from jsonb_array_elements(meal -> 'items') loop
          pos := pos + 1;
          insert into public.nutrition_plan_items (user_id, plan_day_id, meal_slot, meal_label,
                                                   food_item_id, recipe_id, quantity, unit, grams, position)
          values (uid, day_id, meal ->> 'meal_slot', nullif(meal ->> 'meal_label', ''),
                  (c ->> 'food_item_id')::uuid, (c ->> 'recipe_id')::uuid,
                  (c ->> 'grams')::numeric, 'g', (c ->> 'grams')::numeric, pos);
          n_items := n_items + 1;
        end loop;
      end loop;
      plan_days := plan_days || to_jsonb(day_id);
    end loop;
    applied := jsonb_build_object('plan_day_ids', plan_days, 'items', n_items);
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
  ('coach.training_validation', '1.2.0',
   'Contrôle des programmes proposés par le coach sportif : ajoute les types de journée programmés avec les séances (types de l''utilisateur, dates d''aujourd''hui à 12 semaines, pas de glucides bas un jour de séance intense ou longue, pas d''écrasement d''un type changé depuis).'),
  ('coach.sport_prompt', '1.4.0',
   'Prompt du coach sportif : programmer la semaine (séances indiquées par l''utilisateur et type de journée HIGH / MODERATE / LOW de chaque jour) dans une seule carte.')
on conflict do nothing;
