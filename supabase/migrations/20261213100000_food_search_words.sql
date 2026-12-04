-- =============================================================================
-- Tandem — recherche d'aliments par mots-clés
-- La recherche précédente cherchait la phrase entière : « poulet rôti » ne trouvait pas
-- « Poulet, rôti… » (virgule), « oeufs » ne trouvait pas « Oeuf » (pluriel). Chaque mot est
-- désormais cherché séparément, dans n'importe quel ordre, au singulier comme au pluriel ;
-- la similarité des trigrammes reste en secours pour les fautes de frappe.
-- =============================================================================

create or replace function public.search_foods(p_query text, p_limit integer default 30)
returns setof public.food_items
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select trim(regexp_replace(public.fold_search(p_query), '[^a-z0-9]+', ' ', 'g')) as t
  ),
  w as (
    -- Mots d'au moins 2 lettres (raw) ; au-delà de 3 lettres, la marque du pluriel ou du
    -- féminin (es, s, x, e) est retirée (words) : « complètes » trouve « complet ».
    select q.t,
           coalesce(array_agg(x) filter (where char_length(x) >= 2), '{}') as raw,
           coalesce(array_agg(case when char_length(x) > 3 then regexp_replace(x, '(es|s|x|e)$', '') else x end)
                      filter (where char_length(x) >= 2), '{}') as words
    from q left join lateral unnest(string_to_array(q.t, ' ')) as x on true
    group by q.t
  ),
  scored as (
    select f,
           cardinality(w.words) as n,
           (select count(*) from unnest(w.words) x where f.search_text like '%' || x || '%') as hits,
           -- Mots trouvés tels quels : « pâtes » passe avant « pâté ».
           (select count(*) from unnest(w.raw) x where f.search_text like '%' || x || '%') as exact,
           f.search_text like array_to_string(w.words, ' ') || '%' as prefix,
           extensions.word_similarity(coalesce(nullif(array_to_string(w.words, ' '), ''), w.t),
                                      f.search_text) as wsim
    from public.food_items f, w
    where char_length(w.t) >= 2
  )
  select (s.f).* from scored s
  -- Tous les mots présents, ou à défaut une forte ressemblance (faute de frappe).
  where (s.n > 0 and s.hits = s.n) or s.wsim > 0.6
  order by (s.hits = s.n) desc,
           s.exact desc,
           ((s.f).owner_user_id is not null) desc,
           s.prefix desc,
           s.wsim desc,
           char_length((s.f).name),
           (s.f).name
  limit least(greatest(coalesce(p_limit, 30), 1), 100)
$$;
revoke all on function public.search_foods(text, integer) from public, anon;
grant execute on function public.search_foods(text, integer) to authenticated;
