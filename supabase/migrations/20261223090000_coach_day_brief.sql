-- =============================================================================
-- Tandem — migration : bilan du jour unique et usage du coach visible (demandes de Remi du
-- 11/12/2026)
--   * coach_conversations.brief 'day' : un seul bilan par jour (forme, entraînement,
--     alimentation) fait par le coach unique (coach 'global'). L'Accueil en affiche les trois
--     parties sans redemander au modèle. Les anciennes synthèses séparées (form, training,
--     nutrition) restent valides pour l'historique.
--   * coach_usage() : jetons consommés depuis le début du mois et messages du jour, pour
--     afficher à l'utilisateur ce qu'il reste de la limite du coach. ai_usage reste sans aucun
--     droit client : la fonction ne renvoie que deux totaux, pour auth.uid() seulement.
-- Mêmes conventions que les migrations précédentes.
-- =============================================================================

alter table public.coach_conversations
  drop constraint coach_conversations_brief_check,
  drop constraint coach_conversations_brief_coach_check;
alter table public.coach_conversations
  add constraint coach_conversations_brief_check
    check (brief in ('form', 'training', 'nutrition', 'meal', 'session', 'day')),
  add constraint coach_conversations_brief_coach_check
    check (brief is null
           or ((brief in ('nutrition', 'meal')) = (coach = 'nutrition')
               and (brief = 'day') = (coach = 'global')));
comment on column public.coach_conversations.brief is
  'Synthèse préparée par l''app (auto_daily) : day (bilan du jour unique : forme, entraînement, alimentation, coach unique), meal (analyse en direct des repas, écran Nutrition), session (analyse des séances enregistrées ce jour-là, coach entraînement) ; form, training, nutrition : anciennes synthèses séparées (avant le 11/12/2026).';

-- -----------------------------------------------------------------------------
-- Usage du coach de l'utilisateur connecté : mêmes totaux que le contrôle des Edge Functions
-- (jetons du mois UTC, messages tapés ou demandés par l'app depuis minuit UTC).
-- security definer : ai_usage n'est lisible par aucun client ; seuls deux nombres sortent.
-- -----------------------------------------------------------------------------
create function public.coach_usage()
returns table (month_tokens bigint, today_messages bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce((
      select sum(a.input_tokens + a.output_tokens)
      from public.ai_usage a
      where a.user_id = (select auth.uid())
        and a.created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'
    ), 0)::bigint,
    (
      select count(*)
      from public.coach_messages m
      where m.user_id = (select auth.uid())
        and m.role = 'user'
        and m.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'
    )::bigint
$$;
revoke all on function public.coach_usage() from public, anon;
grant execute on function public.coach_usage() to authenticated;

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.day_brief', '1.0.0',
   'Bilan du jour unique (coach unique) : forme, entraînement et alimentation en trois parties titrées, fait une fois par jour (deux relances à la main au plus) ; l''Accueil affiche ses parties sans nouvel appel au modèle.')
on conflict do nothing;
