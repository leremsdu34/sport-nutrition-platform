-- =============================================================================
-- Tandem — migration : résumé du matin (demande de Remi du 12/12/2026)
--   * user_preferences.notify_morning_summary : le rappel du matin devient « ta journée » :
--     type de journée (high, moderate, low), séances prévues, état de forme et météo.
--     Notification locale, comme les autres rappels : rien ne passe par un service push.
--   * user_preferences.weather_place / weather_latitude / weather_longitude : ville choisie
--     pour la météo (prévisions Open-Meteo, gratuites et sans clé). Seules ces coordonnées
--     sont envoyées au service météo, depuis le téléphone. Les trois sont renseignées ensemble.
-- =============================================================================

alter table public.user_preferences
  add column notify_morning_summary boolean not null default true,
  add column weather_place text check (char_length(weather_place) between 1 and 120),
  add column weather_latitude double precision check (weather_latitude between -90 and 90),
  add column weather_longitude double precision check (weather_longitude between -180 and 180),
  add constraint user_preferences_weather_coords_check check (
    (weather_place is null) = (weather_latitude is null)
    and (weather_place is null) = (weather_longitude is null)
  );
comment on column public.user_preferences.notify_morning_summary is
  'Résumé du matin : type de journée, séances, état de forme et météo (notification locale).';
comment on column public.user_preferences.weather_place is
  'Ville de la météo du résumé du matin (affichage).';
comment on column public.user_preferences.weather_latitude is
  'Latitude de la ville de la météo (Open-Meteo).';
comment on column public.user_preferences.weather_longitude is
  'Longitude de la ville de la météo (Open-Meteo).';
