-- =============================================================================
-- Tandem — migration : sécurité et RGPD (droits de la personne, conservation)
--   * Inscription : acceptation des conditions d'utilisation et de la politique de
--     confidentialité enregistrée comme consentement (preuve art. 7), version transmise par
--     l'app dans les métadonnées d'inscription (legal_version).
--   * export_my_data() : droit d'accès et à la portabilité (art. 15 et 20). Toutes les tables
--     du schéma public liées au compte (les futures tables sont incluses d'office), la liste
--     des fichiers stockés et le compte, en JSON. Limité à EXPORTS_PER_DAY par 24 heures, tracé
--     (privacy_requests + audit_logs, sans contenu).
--   * La suppression du compte (art. 17) passe par l'Edge Function « privacy » (fichiers du
--     Storage puis compte, cascade en base). Correctif : un compte avec des données de santé
--     ou des objectifs nutritionnels ne pouvait pas être supprimé (déclencheurs de journal).
--   * Conservation (dossier Phase 0, tableau de conservation) : la tâche quotidienne purge
--     aussi les événements traités (90 jours), le journal d'audit (12 mois), les demandes RGPD
--     traitées (12 mois) et les conversations du coach sans activité depuis 12 mois.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Inscription : documents légaux acceptés
-- -----------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  legal text := left(nullif(trim(new.raw_user_meta_data ->> 'legal_version'), ''), 32);
begin
  insert into public.user_profiles (user_id) values (new.id);
  insert into public.user_preferences (user_id) values (new.id);
  insert into public.user_training_preferences (user_id) values (new.id);
  insert into public.user_nutrition_preferences (user_id) values (new.id);
  insert into public.domain_events (user_id, event_type, aggregate_type, aggregate_id)
    values (new.id, 'user.created', 'user', new.id::text);
  -- Case cochée à l'inscription : l'app envoie la version des textes affichés.
  if legal is not null then
    insert into public.user_consents (user_id, consent_type, document_version, granted)
    values (new.id, 'terms', legal, true), (new.id, 'privacy_policy', legal, true);
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Suppression du compte : les déclencheurs qui tracent une suppression (journal de santé,
-- historique des objectifs nutritionnels) écrivaient une ligne pour un compte en cours de
-- suppression, et la clé étrangère bloquait toute la suppression. Pendant la cascade, le
-- compte n'existe déjà plus : rien à tracer.
-- -----------------------------------------------------------------------------
create or replace function private.audit_health_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Ligne générique en jsonb : la fonction sert à plusieurs tables aux colonnes différentes.
  rec jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  meta jsonb := jsonb_build_object('op', lower(tg_op));
  uid uuid := (rec ->> 'user_id')::uuid;
begin
  if tg_op = 'DELETE' and not exists (select 1 from auth.users u where u.id = uid) then
    return null;
  end if;
  if tg_table_name = 'user_constraints' then
    if not (rec ->> 'is_health')::boolean then
      return null;
    end if;
    meta := meta || jsonb_build_object('category', rec ->> 'category');
  end if;
  insert into public.audit_logs (user_id, actor, action, target, metadata)
  values (
    uid,
    case when (select auth.uid()) = uid then 'user' else 'system' end,
    'health_data.write',
    tg_table_name,
    meta
  );
  return null;
end;
$$;

create or replace function private.log_target_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rec public.nutrition_day_types := case when tg_op = 'DELETE' then old else new end;
begin
  if tg_op = 'UPDATE' and (to_jsonb(old) - 'updated_at' - 'position')
                          = (to_jsonb(new) - 'updated_at' - 'position') then
    return null;
  end if;
  if tg_op = 'DELETE' and not exists (select 1 from auth.users u where u.id = rec.user_id) then
    return null;
  end if;
  insert into public.nutrition_target_history (user_id, day_type_id, op, snapshot)
  values (rec.user_id, rec.id, lower(tg_op),
          to_jsonb(rec) - 'user_id' - 'created_at' - 'updated_at');
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Droit d'accès et portabilité : export de toutes les données de l'appelant
-- -----------------------------------------------------------------------------
create function public.export_my_data()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  t record;
  table_rows jsonb;
  tables jsonb := '{}'::jsonb;
  files jsonb := '[]'::jsonb;
  account jsonb;
  recent int;
begin
  if uid is null then
    raise exception 'authentification requise' using errcode = 'insufficient_privilege';
  end if;
  -- Verrou par utilisateur : deux exports simultanés ne contournent pas la limite.
  perform pg_advisory_xact_lock(hashtextextended('privacy.export:' || uid::text, 0));
  select count(*) into recent from public.privacy_requests
   where user_id = uid and kind = 'export' and requested_at > now() - interval '24 hours';
  if recent >= 5 then
    -- PT429 : PostgREST répond 429.
    raise exception 'trop d''exports en 24 heures' using errcode = 'PT429';
  end if;

  -- Toute table du schéma public liée au compte (clé étrangère vers auth.users : user_id,
  -- owner_user_id…), y compris les tables ajoutées plus tard.
  for t in
    select c.relname::text as name, a.attname::text as col
      from pg_constraint k
      join pg_class c on c.oid = k.conrelid
      join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute a on a.attrelid = c.oid and a.attnum = k.conkey[1]
     where k.contype = 'f' and k.confrelid = 'auth.users'::regclass
       and n.nspname = 'public' and array_length(k.conkey, 1) = 1
     order by c.relname, a.attname
  loop
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x where x.%I = $1',
      t.name, t.col)
      into table_rows using uid;
    if jsonb_array_length(table_rows) > 0 then
      tables := tables || jsonb_build_object(t.name, table_rows);
    end if;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'path', o.name)
                            order by o.name), '[]'::jsonb)
    into files
    from storage.objects o
   where (storage.foldername(o.name))[1] = uid::text;

  select jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at)
    into account from auth.users u where u.id = uid;

  insert into public.privacy_requests (user_id, kind, status, completed_at)
  values (uid, 'export', 'completed', now());
  insert into public.audit_logs (user_id, actor, action, metadata)
  values (uid, 'user', 'privacy.export',
          jsonb_build_object('tables', (select count(*) from jsonb_object_keys(tables)),
                             'files', jsonb_array_length(files)));

  return jsonb_build_object(
    'format_version', 1,
    'generated_at', now(),
    'account', account,
    'tables', tables,
    'files', files
  );
end;
$$;
comment on function public.export_my_data() is
  'Export RGPD (art. 15 et 20) de toutes les données de l''appelant, en JSON ; 5 par 24 heures.';
revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

-- -----------------------------------------------------------------------------
-- Journal d'audit : append-only, sauf la purge de conservation de la tâche quotidienne
-- (réglage local à sa transaction, inaccessible depuis l'API).
-- -----------------------------------------------------------------------------
drop trigger audit_logs_append_only on public.audit_logs;
create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row when (pg_trigger_depth() = 0
                     and current_setting('tandem.retention_purge', true) is distinct from 'on')
  execute function private.forbid_mutation();

-- -----------------------------------------------------------------------------
-- Tâche quotidienne : durées de conservation
-- -----------------------------------------------------------------------------
create or replace function public.run_daily_maintenance()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  expired_alerts int;
  purged_documents int;
  purged_conversations int;
  purged_events int;
  purged_audit int;
  purged_requests int;
  url text;
  token text;
  photo_call text := 'skipped';
begin
  -- Alertes : un jour de marge pour les fuseaux en avance sur UTC.
  update public.coordination_alerts
     set status = 'expired', decided_at = now()
   where status = 'open' and local_date < current_date - 1;
  get diagnostics expired_alerts = row_count;

  delete from public.coach_documents
   where conversation_id is null and created_at < now() - interval '24 hours';
  get diagnostics purged_documents = row_count;

  -- Conversations du coach sans activité depuis 12 mois (aussi pour qui n'ouvre plus le coach).
  delete from public.coach_conversations where last_message_at < now() - interval '12 months';
  get diagnostics purged_conversations = row_count;

  delete from public.domain_events
   where processed_at is not null and processed_at < now() - interval '90 days';
  get diagnostics purged_events = row_count;

  delete from public.privacy_requests
   where status in ('completed', 'failed') and requested_at < now() - interval '12 months';
  get diagnostics purged_requests = row_count;

  perform set_config('tandem.retention_purge', 'on', true);
  delete from public.audit_logs where created_at < now() - interval '12 months';
  get diagnostics purged_audit = row_count;
  perform set_config('tandem.retention_purge', 'off', true);

  if to_regclass('vault.decrypted_secrets') is not null and to_regprocedure(
       'net.http_post(text,jsonb,jsonb,jsonb,integer)') is not null then
    execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1'
      into url using 'tandem_project_url';
    execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1'
      into token using 'tandem_maintenance_token';
    if url is not null and token is not null then
      execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 30000)'
        using rtrim(url, '/') || '/functions/v1/maintenance',
              '{}'::jsonb,
              jsonb_build_object('Content-Type', 'application/json',
                                 'Authorization', 'Bearer ' || token);
      photo_call := 'requested';
    else
      photo_call := 'not_configured';
    end if;
  end if;

  return jsonb_build_object(
    'expired_alerts', expired_alerts,
    'purged_documents', purged_documents,
    'purged_conversations', purged_conversations,
    'purged_events', purged_events,
    'purged_audit_logs', purged_audit,
    'purged_privacy_requests', purged_requests,
    'photo_purge', photo_call
  );
end;
$$;
comment on function public.run_daily_maintenance() is
  'Tâche quotidienne (pg_cron) : alertes périmées, durées de conservation, purge des photos.';
revoke all on function public.run_daily_maintenance() from public, anon, authenticated;
grant execute on function public.run_daily_maintenance() to service_role;
