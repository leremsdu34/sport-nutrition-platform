-- Reproduction minimale de l'environnement Supabase (rôles, schéma auth, auth.uid())
-- pour exécuter migrations et tests pgTAP sans Docker. La CI utilise le vrai Supabase CLI.
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create schema extensions;
create schema auth;
grant usage on schema public, extensions to anon, authenticated, service_role;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(coalesce(
    current_setting('request.jwt.claim.sub', true),
    current_setting('request.jwt.claims', true)::jsonb ->> 'sub'), '')::uuid
$$;
-- Comme les projets Supabase récents (auto_expose_new_tables = false) : aucun droit par défaut
-- des rôles de l'API sur les objets créés dans public ; les migrations les donnent explicitement.
alter database postgres set search_path = "$user", public, extensions;
alter role anon set search_path = "$user", public, extensions;
alter role authenticated set search_path = "$user", public, extensions;
