-- =============================================================================
-- Tandem — migration : compte rendu du coach plus visuel (demande de Remi du 16/12/2026)
--   * Même contenu du prompt maître ; forme hiérarchisée : intertitres avec émoticône,
--     puces courtes, chiffres clés en gras, recommandation « 👉 » encadrée par l'app.
--   * Version du prompt, pour la traçabilité (cahier § 16).
-- =============================================================================

insert into public.algorithm_versions (algorithm_id, version, description) values
  ('coach.master_prompt', '1.1.0',
   'Prompt maître 1.0.0 au même contenu, mise en forme visuelle : intertitres avec émoticône, puces courtes, chiffres clés en gras, recommandation « 👉 ».')
on conflict do nothing;
