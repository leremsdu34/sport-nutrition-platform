-- =============================================================================
-- Tandem — migration : rappels et tâches planifiées (module notifications ; cahier § 16,
-- dossier Phase 0 tableau de conservation)
--   * user_preferences : rappel du check-in et heures des rappels (matin, soir). Les rappels
--     sont programmés sur le téléphone (notifications locales) à partir de ces réglages : aucun
--     contenu de santé ne transite par un service de notification.
--   * run_daily_maintenance() : tâche quotidienne (pg_cron, 03:15 UTC) qui fait ce que l'app
--     ne faisait qu'à l'ouverture :
--       - alertes de coordination ouvertes dont la date est passée → « expired » ;
--       - documents du coach jamais envoyés, de plus de 24 heures → effacés ;
--       - photos de repas de plus de 30 jours non gardées : appel de l'Edge Function
--         « maintenance » (pg_net), car un fichier du Storage s'efface par l'API Storage.
--     L'appel HTTP demande l'URL du projet dans le Vault (secret « tandem_project_url ») ;
--     sans elle, seules les tâches SQL tournent.
--   * verify_maintenance_token() : l'Edge Function vérifie le jeton de l'appel (secret du
--     Vault créé ici, aléatoire, jamais dans le dépôt). Réservée à service_role.
-- pg_cron, pg_net et le Vault existent sur Supabase ; absents (base de test sans Docker), la
-- planification est sautée et la fonction reste appelable à la main.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Réglages des rappels
-- -----------------------------------------------------------------------------
alter table public.user_preferences
  add column notify_checkin   boolean not null default true,
  add column reminder_morning time not null default '08:00'
    check (reminder_morning between '05:00' and '11:59'),
  add column reminder_evening time not null default '20:30'
    check (reminder_evening between '17:00' and '22:59');
comment on column public.user_preferences.notify_checkin is
  'Rappel du check-in du matin (notification locale).';
comment on column public.user_preferences.reminder_morning is
  'Heure locale des rappels du matin : check-in, séance du jour, point de coordination.';
comment on column public.user_preferences.reminder_evening is
  'Heure locale des rappels du soir : ressenti de séance (RPE), journal alimentaire.';

-- -----------------------------------------------------------------------------
-- Jeton de l'appel planifié (Vault)
-- -----------------------------------------------------------------------------
do $$
begin
  if to_regclass('vault.decrypted_secrets') is not null
     and not exists (select 1 from vault.decrypted_secrets where name = 'tandem_maintenance_token')
  then
    perform vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'tandem_maintenance_token',
      'Jeton de l''appel quotidien de l''Edge Function maintenance (pg_cron).'
    );
  end if;
end;
$$;

create function public.verify_maintenance_token(p_token text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  expected text;
begin
  if p_token is null or char_length(p_token) < 32 or to_regclass('vault.decrypted_secrets') is null then
    return false;
  end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1'
    into expected using 'tandem_maintenance_token';
  return expected is not null and expected = p_token;
end;
$$;
comment on function public.verify_maintenance_token(text) is
  'Vrai si le jeton est celui de l''appel planifié (Vault). Réservée à service_role.';
revoke all on function public.verify_maintenance_token(text) from public, anon, authenticated;
grant execute on function public.verify_maintenance_token(text) to service_role;

-- -----------------------------------------------------------------------------
-- Tâche quotidienne
-- -----------------------------------------------------------------------------
create function public.run_daily_maintenance()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  expired_alerts int;
  purged_documents int;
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
    'photo_purge', photo_call
  );
end;
$$;
comment on function public.run_daily_maintenance() is
  'Tâche quotidienne (pg_cron) : alertes périmées, documents non envoyés, purge des photos.';
revoke all on function public.run_daily_maintenance() from public, anon, authenticated;
grant execute on function public.run_daily_maintenance() to service_role;

-- -----------------------------------------------------------------------------
-- Planification (Supabase : pg_cron + pg_net)
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    execute $cron$
      select cron.schedule('tandem-daily-maintenance', '15 3 * * *',
                           'select public.run_daily_maintenance()')
    $cron$;
  end if;
end;
$$;
