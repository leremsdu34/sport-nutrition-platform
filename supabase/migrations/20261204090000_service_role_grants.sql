-- Droits explicites du rôle service_role (Edge Functions du coach, jobs internes).
--
-- Les projets Supabase créés depuis le changement de mai 2026 n'exposent plus automatiquement
-- les nouvelles tables aux rôles de l'API (anon, authenticated, service_role). Les droits de
-- authenticated étaient déjà explicites ; ceux de service_role ne l'étaient pas : en staging,
-- le coach ne pouvait pas créer sa conversation (« Une erreur est survenue »).
--
-- service_role ne sert que côté serveur (jamais dans l'app) et contourne la RLS : on lui rend
-- les droits qu'il avait par défaut, sur l'existant et sur les objets futurs. anon et
-- authenticated restent gérés table par table.
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to service_role;
alter default privileges in schema public
  grant execute on functions to service_role;
