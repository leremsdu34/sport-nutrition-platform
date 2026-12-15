-- =============================================================================
-- Tandem — migration : avertissements de la carte de séances sur le volume réel (Remi, 15/12/2026)
--   * La carte compare les minutes de séance prévues au volume réellement fait (moyenne des
--     4 dernières semaines), au lieu de la charge sRPE (durée × note d'effort).
--   * Le coach ne lit plus ni la charge ni les notes d'effort : état du jour sur les mesures.
-- =============================================================================

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.training_validation', '1.4.0',
   'Validation des changements de programme : volume prévu en minutes de séance comparé au volume réalisé des 4 dernières semaines (plus de charge sRPE) ; avertissements seulement, jamais de refus.')
on conflict do nothing;
