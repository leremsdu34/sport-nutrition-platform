-- =============================================================================
-- Tandem — aliment introuvable : composition estimée par l'IA
-- Même Edge Function que la photo de repas (corps « kind: estimate »), consentement « coach IA »,
-- quota quotidien partagé avec les photos. L'app enregistre le résultat comme aliment personnel
-- (catégorie « Valeurs estimées par l'IA »), modifiable ensuite. Aucune table ne change.
-- =============================================================================

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('food.ai_estimate', '1.0.0',
   'Estimation par le modèle d''IA de la composition pour 100 g (ou 100 ml) d''un aliment introuvable dans Ciqual et Open Food Facts, à partir de son nom. Sortie bornée et contrôlée (macros au plus 100 g pour 100 g, sucres dans les glucides) ; enregistrée comme aliment personnel marqué « estimé ».');
