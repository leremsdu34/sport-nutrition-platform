-- =============================================================================
-- Tandem — migration : météo du résumé du matin à la position du téléphone (Remi, 12/12/2026)
--   * user_preferences.weather_use_location : la météo suit la position approximative du
--     téléphone. La position reste sur le téléphone (jamais en base) ; la ville choisie
--     (weather_place) sert quand la position est indisponible ou refusée.
-- =============================================================================

alter table public.user_preferences
  add column weather_use_location boolean not null default false;
comment on column public.user_preferences.weather_use_location is
  'Météo du résumé du matin à la position approximative du téléphone (non stockée en base).';
