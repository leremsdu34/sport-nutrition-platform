-- =============================================================================
-- Tandem — migration : coach unique de l'onglet Coach (demande de Remi du 08/12/2026)
--   * coach 'global' : l'onglet Coach réunit les deux coachs (alimentation et entraînement)
--     en un seul, qui combine les conseils sans avoir à choisir. Les coachs spécialisés
--     restent sur leurs écrans : 'nutrition' (écran Nutrition) et 'sport' (écran Sport),
--     chacun compétent dans les deux domaines.
--   * Versions des prompts et de l'analyse des repas, pour la traçabilité (cahier § 16).
-- Mêmes conventions que les migrations précédentes.
-- =============================================================================

alter table public.coach_conversations drop constraint coach_conversations_coach_check;
alter table public.coach_conversations add constraint coach_conversations_coach_check
  check (coach in ('nutrition', 'sport', 'global'));

alter table public.coach_proposals drop constraint coach_proposals_coach_check;
alter table public.coach_proposals add constraint coach_proposals_coach_check
  check (coach in ('nutrition', 'sport', 'global'));

alter table public.coach_documents drop constraint coach_documents_coach_check;
alter table public.coach_documents add constraint coach_documents_coach_check
  check (coach in ('nutrition', 'sport', 'global'));

alter table public.ai_usage drop constraint ai_usage_coach_check;
alter table public.ai_usage add constraint ai_usage_coach_check
  check (coach in ('nutrition', 'sport', 'global', 'photo', 'document'));

comment on column public.coach_conversations.coach is
  'nutrition : coach alimentaire (écran Nutrition) ; sport : coach entraînement (écran Sport) ; global : coach de l''onglet Coach, alimentation et entraînement réunis.';

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.global_prompt', '1.0.0',
   'Coach unique de l''onglet Coach : nutritionniste du sport et entraîneur à la fois ; chaque conseil relie les repas (aliments précis et grammes, plan alimentaire, carb cycling) aux séances (type, horaire, charge, récupération), avec tous les outils des deux coachs.'),
  ('coach.nutrition_prompt', '1.7.0',
   'Coach alimentaire de l''écran Nutrition, compétent aussi en entraînement : bilan de la journée qui relie les aliments aux objectifs par macro et aux séances du jour (type, horaire), échange sur la journée affichée (y compris un jour passé).'),
  ('coach.sport_prompt', '1.7.0',
   'Coach entraînement de l''écran Sport, compétent aussi en nutrition du sport : chaque séance conseillée vient avec quoi manger avant et après (aliments précis et grammes) d''après l''analyse des repas du jour.'),
  ('coach.meal_analysis', '1.2.0',
   'Analyse des repas d''un jour (aujourd''hui ou un jour passé) : heure, type et intitulé des séances réalisées et prévues, pour relier les repas à l''entraînement.')
on conflict do nothing;
