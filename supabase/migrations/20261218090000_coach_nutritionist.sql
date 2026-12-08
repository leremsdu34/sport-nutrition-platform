-- =============================================================================
-- Tandem — migration : coach alimentaire en nutritionniste du sport (retour de Remi, 08/12)
-- Versions du prompt et de l'analyse des repas, pour la traçabilité (cahier § 16).
-- =============================================================================

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.nutrition_prompt', '1.6.0',
   'Coach alimentaire en nutritionniste du sport : conseils fondés sur la stratégie du plan (carb cycling ou objectifs fixes), le niveau de glucides du jour et l''heure des séances ; repas proposés vérifiés sur l''énergie, les protéines, les glucides et les lipides.'),
  ('coach.meal_analysis', '1.1.0',
   'Analyse des repas du jour : stratégie du plan (carb cycling si plusieurs niveaux de glucides), repères du niveau de glucides du jour, types de journée et séances des deux jours suivants, heure des séances prévues.')
on conflict do nothing;
