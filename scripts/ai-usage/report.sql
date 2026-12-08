-- Mesure de l'usage du coach IA sur 30 jours (agrégats seulement : aucun texte ni identifiant).
-- Lancé par le workflow « Diagnostic coach » (entrée usage = staging ou production).
with u as (
  select
    a.created_at, a.model, a.outcome, a.requests, a.input_tokens, a.output_tokens,
    a.cache_read_tokens, a.user_id,
    case
      when a.coach = 'photo' and a.prompt_version like 'estimate-%' then 'aliment_estime'
      when a.coach = 'photo' then 'photo'
      when a.coach = 'document' then 'document'
      when c.origin = 'auto_daily' and coalesce(m.automatic, true) then 'brief_' || c.brief
      when c.origin = 'auto_daily' then 'question_sous_brief_' || c.brief
      when c.origin = 'auto_weekly' then 'bilan_semaine_' || a.coach
      when m.automatic then 'auto_' || a.coach
      else 'chat_' || a.coach
    end as type
  from public.ai_usage a
  left join public.coach_conversations c on c.id = a.conversation_id
  left join lateral (
    select x.automatic from public.coach_messages x
    where x.conversation_id = a.conversation_id and x.role = 'assistant'
      and x.created_at <= a.created_at
    order by x.created_at desc limit 1
  ) m on true
  where a.created_at > now() - interval '30 days'
)
select jsonb_build_object(
  'utilisateurs', (select count(distinct user_id) from u),
  'jours_actifs', (select count(distinct (created_at at time zone 'Europe/Paris')::date) from u),
  'premier', (select min(created_at) from u),
  'par_type', (select jsonb_agg(t order by t.type, t.outcome) from (
    select type, outcome, count(*) as appels, sum(requests) as requetes,
      round(avg(input_tokens)) as entree_moy, round(avg(output_tokens)) as sortie_moy,
      max(input_tokens) as entree_max,
      round(avg(input_tokens::numeric / nullif(requests, 0))) as entree_par_requete,
      sum(input_tokens) as entree_tot, sum(output_tokens) as sortie_tot,
      sum(cache_read_tokens) as cache_tot,
      string_agg(distinct model, ',') as modeles
    from u group by type, outcome) t),
  'par_jour', (select jsonb_agg(d order by d.jour) from (
    select (created_at at time zone 'Europe/Paris')::date as jour, count(*) as appels,
      sum(requests) as requetes, sum(input_tokens) as entree, sum(output_tokens) as sortie
    from u group by 1) d)
) as rapport;
