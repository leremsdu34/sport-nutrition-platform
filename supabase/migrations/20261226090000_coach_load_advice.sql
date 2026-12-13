-- =============================================================================
-- Tandem — migration : la charge ne bloque plus le programme (demande de Remi du 13/12/2026)
--   * Le coach programme toujours la semaine demandée : une hausse de charge brutale ou une
--     séance intense quand l'état du jour est « à ménager » donnent un avertissement sur la
--     carte, plus un refus.
--   * Versions des prompts et de la validation, pour la traçabilité (cahier § 16).
-- =============================================================================

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.training_validation', '1.3.0',
   'Validation des changements de programme : schéma des séances, dates, exercices et types de journée contrôlés ; la charge prévue (hausse hebdomadaire, état du jour « à ménager ») ne bloque jamais, elle donne des avertissements sur la carte.'),
  ('coach.sport_prompt', '1.9.0',
   'Coach entraînement : programme toujours la semaine ou les séances demandées, même si la charge monte fort ; donne son avis et une variante plus légère sans refuser.'),
  ('coach.nutrition_prompt', '1.9.0',
   'Coach alimentaire : les règles de charge guident ses propositions de séances mais ne bloquent jamais une demande de l''utilisateur.'),
  ('coach.global_prompt', '1.2.0',
   'Coach unique : programme toujours la semaine ou les séances demandées, avec un avis sur la charge, sans refuser.')
on conflict do nothing;
