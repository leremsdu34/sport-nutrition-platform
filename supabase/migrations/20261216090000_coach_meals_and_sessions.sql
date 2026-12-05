-- Coach IA : chaque coach gère les repas ET les séances. Aucun changement de schéma : la
-- fonction d'application des cartes (decide_coach_proposal) applique déjà tous les types de
-- carte quel que soit le coach qui les a proposées ; seuls les prompts changent de version.
insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.nutrition_prompt', '1.4.0',
   'Prompt du coach alimentaire : programme aussi les séances (propose_training_change, avec l''état d''entraînement, le calendrier, l''historique et les exercices) et la semaine complète, séances et repas ; ne renvoie plus vers le coach sportif.'),
  ('coach.sport_prompt', '1.6.0',
   'Prompt du coach sportif : prépare aussi les repas assortis au programme (propose_nutrition_plan, create_meal_proposal, recherche d''aliments et calcul par le moteur nutritionnel).')
on conflict do nothing;
