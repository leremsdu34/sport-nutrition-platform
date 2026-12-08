-- =============================================================================
-- Tandem — validation automatique des séances prévues par les activités importées
--   Une activité qui arrive d'une source synchronisée (Health Connect, Apple Santé, fichier…)
--   et qui n'est liée à aucune séance prévue est rattachée à la séance prévue du même jour
--   local et du même sport, encore au planning et libre. Le déclencheur existant
--   activities_sync_planned la marque alors « réalisée ».
--   S'il y en a plusieurs ce jour-là, la plus proche de l'heure de début est choisie.
--   Cas couverts : création d'une activité importée, et fusion d'un import dans une activité
--   saisie à la main (passage à « mesurée »). Une activité que l'utilisateur a déliée n'est
--   jamais reliée à nouveau.
-- =============================================================================

create function private.link_imported_activity_to_plan()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.planned_session_id is not null or new.source_type = 'manual' and new.data_quality <> 'measured' then
    return new;
  end if;
  if tg_op = 'UPDATE' and not (old.planned_session_id is null and old.data_quality <> 'measured'
                               and new.data_quality = 'measured') then
    return new;
  end if;
  -- La fonction d'import est security definer : le propriétaire est filtré explicitement.
  select p.id into new.planned_session_id
  from public.planned_sessions p
  where p.user_id = new.user_id
    and p.scheduled_on = new.local_date
    and p.sport = new.sport
    and p.status = 'planned'
    and not exists (select 1 from public.activities a
                    where a.planned_session_id = p.id and a.id <> new.id)
  order by p.start_time is null,
           abs(extract(epoch from (p.start_time
                 - (new.started_at at time zone new.timezone)::time))),
           p.created_at
  limit 1;
  -- activities_sync_planned (after update of planned_session_id) ne voit que les colonnes de
  -- la requête : lors d'une fusion, la séance est marquée réalisée ici.
  if tg_op = 'UPDATE' and new.planned_session_id is not null then
    update public.planned_sessions set status = 'completed', replaced_by_id = null
    where id = new.planned_session_id and status <> 'completed';
  end if;
  return new;
end;
$$;
comment on function private.link_imported_activity_to_plan() is
  'Rattache une activité importée à la séance prévue du même jour et du même sport.';

-- Nom choisi pour passer après activities_prepare (ordre alphabétique) : local_date est calculée.
create trigger activities_prepare_planned_link before insert or update on public.activities
  for each row execute function private.link_imported_activity_to_plan();
