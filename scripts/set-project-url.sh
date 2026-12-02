#!/usr/bin/env bash
# Enregistre l'URL du projet Supabase dans le Vault (secret « tandem_project_url ») : la tâche
# quotidienne (public.run_daily_maintenance, pg_cron) s'en sert pour appeler l'Edge Function
# « maintenance ». Idempotent ; l'URL n'est pas un secret, le Vault sert de configuration.
# Usage (après supabase link) : PROJECT_REF=xxxx scripts/set-project-url.sh
set -euo pipefail
: "${PROJECT_REF:?PROJECT_REF manquant}"
[[ "$PROJECT_REF" =~ ^[a-z0-9]{10,40}$ ]] || { echo "PROJECT_REF invalide" >&2; exit 1; }
url="https://${PROJECT_REF}.supabase.co"
sql="$(mktemp)"
trap 'rm -f "$sql"' EXIT
cat > "$sql" <<SQL
do \$\$
declare
  existing uuid;
begin
  select id into existing from vault.secrets where name = 'tandem_project_url';
  if existing is null then
    perform vault.create_secret('${url}', 'tandem_project_url', 'URL du projet (tâche quotidienne).');
  else
    perform vault.update_secret(existing, '${url}');
  end if;
end;
\$\$;
SQL
supabase db query --remote --yes --file "$sql"
echo "URL du projet enregistrée dans le Vault."
