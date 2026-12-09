-- =============================================================================
-- Tandem — migration : analyse des séances par le coach et niveau décrit (demandes de Remi
-- du 09/12/2026)
--   * user_training_preferences.level_description : le niveau décrit librement par
--     l'utilisateur (Profil > Sport), base de départ du coach pour juger la progression.
--   * Versions des prompts et des nouveaux calculs, pour la traçabilité (cahier § 16).
-- Mêmes conventions que les migrations précédentes.
-- =============================================================================

alter table public.user_training_preferences
  add column level_description text
  check (level_description is null or char_length(level_description) <= 1000);

comment on column public.user_training_preferences.level_description is
  'Niveau décrit librement par l''utilisateur (historique, chronos, séances repères, objectifs) : base de départ des coachs pour conseiller la progression.';

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.sport_prompt', '1.8.0',
   'Coach entraînement : analyse d''une séance réalisée comme un entraîneur (comparaison datée avec la séance semblable précédente, fait marquant chiffré bloc par bloc, mécanique de foulée, point à surveiller expliqué, suite concrète et lien avec la nutrition du jour) ; durées en heures et minutes ; niveau décrit par l''utilisateur.'),
  ('coach.global_prompt', '1.1.0',
   'Coach unique : même analyse des séances réalisées que le coach entraînement ; durées en heures et minutes ; niveau décrit par l''utilisateur.'),
  ('coach.nutrition_prompt', '1.8.0',
   'Coach alimentaire : durées en heures et minutes (« 1 h 03 », jamais « 63 min »).'),
  ('coach.document_reading', '1.1.0',
   'Lecture des documents : grands tableaux (intervalles d''une séance) transcrits en CSV « ; », une ligne par intervalle, colonnes d''une autre page rattachées aux mêmes lignes.'),
  ('training.session_analysis', '1.0.0',
   'Analyse d''une séance réalisée : durée, distance, allure, vitesse, FC, mètres par battement, cadence ; séances semblables précédentes (même sport et même type, 120 jours) et écarts calculés.'),
  ('training.interval_table', '1.0.0',
   'Tableau des intervalles d''un document : blocs de course (FC, allure, foulée, rapport vertical), FC des récupérations, dérive, course continue la plus longue, meilleures valeurs de foulée.')
on conflict do nothing;
