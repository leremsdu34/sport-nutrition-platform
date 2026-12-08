#!/usr/bin/env bash
# Rapport d'usage du coach IA (agrégats sur 30 jours) via l'API de gestion Supabase.
# Variables : SUPABASE_ACCESS_TOKEN, PROJECT_REF.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
body="$(jq -n --rawfile q "$here/report.sql" '{query: $q}')"
curl -sS --fail-with-body -X POST "https://api.supabase.com/v1/projects/$PROJECT_REF/database/query" \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H 'Content-Type: application/json' \
  -d "$body" | jq '.[0].rapport'
