-- =============================================================================
-- Tandem — migration : coach repas en direct (écran Nutrition)
--   * coach_conversations.brief 'meal' : analyse en direct des repas du jour par le coach
--     alimentaire, sur l'écran Nutrition (sous les repas). Une conversation par jour ; l'app la relance
--     après chaque saisie (au plus 12 fois par jour, contrôlé par le serveur) et l'utilisateur
--     peut y poser ses questions au coach.
--   * coach_messages.automatic : tour demandé par l'app (synthèse, bilan, analyse de repas)
--     et non tapé par l'utilisateur. Seuls ces tours comptent dans la limite d'actualisations
--     d'une synthèse : les questions posées dans la même conversation n'en consomment pas.
-- =============================================================================

alter table public.coach_conversations
  drop constraint coach_conversations_brief_check,
  drop constraint coach_conversations_brief_coach_check;
alter table public.coach_conversations
  add constraint coach_conversations_brief_check
    check (brief in ('form', 'training', 'nutrition', 'meal')),
  add constraint coach_conversations_brief_coach_check
    check (brief is null or (brief in ('nutrition', 'meal')) = (coach = 'nutrition'));
comment on column public.coach_conversations.brief is
  'Synthèse du jour préparée par l''app (auto_daily) : form (état de forme), training (bilan entraînement), nutrition (bilan alimentation), meal (analyse en direct des repas, écran Nutrition).';

alter table public.coach_messages
  add column automatic boolean not null default false;
comment on column public.coach_messages.automatic is
  'Tour demandé automatiquement par l''app (synthèse du jour, bilan de la semaine, analyse des repas), pas tapé par l''utilisateur.';

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.nutrition_prompt', '1.5.0',
   'Coach alimentaire : conseils fondés sur le plan alimentaire du jour, analyse chiffrée du repas noté et propositions d''aliments précis avec quantités pour le repas suivant (outil get_meal_analysis), plus de conseil général sans aliment ni quantité.'),
  ('coach.meal_analysis', '1.0.0',
   'Analyse des repas du jour (outil get_meal_analysis) : objectifs par repas (répartition du type de journée), écart au plan, cible du prochain repas recalculée sur le reste de la journée au prorata des repas restants, aliments habituels des 21 derniers jours.')
on conflict do nothing;

-- Tours déjà enregistrés dans les conversations automatiques : comptés comme avant (tous).
update public.coach_messages m
   set automatic = true
  from public.coach_conversations c
 where c.id = m.conversation_id
   and c.origin in ('auto_daily', 'auto_weekly');
