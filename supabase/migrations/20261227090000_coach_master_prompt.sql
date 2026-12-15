-- =============================================================================
-- Tandem — migration : prompt maître commun aux trois coachs (demande de Remi du 15/12/2026)
--   * Le même socle (identité, profil, données Garmin, expertise multisport, progression,
--     programmation, séances pour la montre, nutrition du sport, coordination, récupération,
--     méthode, format, fiabilité, personnalité) en tête des trois prompts ; chaque coach se
--     spécialise ensuite selon l'endroit de l'application (onglet Coach, Nutrition, Sport).
--   * Versions des prompts, pour la traçabilité (cahier § 16).
-- =============================================================================

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.master_prompt', '1.0.0',
   'Prompt maître de Remi commun aux trois coachs, adapté à l''application : documents lus (PDF, captures, texte, CSV), chiffres venant des moteurs, export Garmin en FIT par les cartes validées.'),
  ('coach.global_prompt', '2.0.0',
   'Coach de l''onglet Coach : prompt maître en tête, puis entraînement et alimentation réunis.'),
  ('coach.sport_prompt', '2.0.0',
   'Coach de l''écran Sport : prompt maître en tête, puis spécialisation entraînement ; analyse de séance en sept parties.'),
  ('coach.nutrition_prompt', '2.0.0',
   'Coach de l''écran Nutrition : prompt maître en tête, puis spécialisation nutrition du sport.')
on conflict do nothing;
