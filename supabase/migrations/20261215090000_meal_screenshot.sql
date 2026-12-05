-- =============================================================================
-- Tandem — repas depuis une capture d'écran d'une autre application
-- Même Edge Function que la photo de repas (meal-photo, mode « screenshot ») : le modèle lit
-- les aliments, quantités et valeurs affichés ; les valeurs lues sont proposées comme aliment
-- personnel à côté des correspondances de la base. Rien n'est enregistré sans validation.
-- =============================================================================

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('meal_photo.screenshot', '1.0.0',
   'Lecture d''une capture d''écran d''une autre application (journal alimentaire, livraison, recette) par le modèle d''IA : aliments, quantités converties en grammes et valeurs affichées recopiées. Valeurs lues ramenées à 100 g et proposées en tête, puis correspondance avec la base (aliments personnels, CIQUAL, Open Food Facts). Rien n''est enregistré sans validation.');
