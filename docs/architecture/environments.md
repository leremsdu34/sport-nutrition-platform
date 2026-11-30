# Environnements et déploiement

|             | development                                          | staging                                 | production                          |
| ----------- | ---------------------------------------------------- | --------------------------------------- | ----------------------------------- |
| Base        | Supabase local (Docker)                              | projet Supabase « tandem-staging », UE  | projet Supabase « tandem-prod », UE |
| App         | `APP_VARIANT=development`, id `app.tandem.coach.dev` | `.staging`                              | `app.tandem.coach`                  |
| EAS         | profil `development`                                 | profil `staging` (distribution interne) | profil `production`                 |
| Web         | `pnpm dev`                                           | Vercel preview                          | Vercel production                   |
| Déploiement | —                                                    | automatique à chaque push sur `main`    | manuel, approbation requise         |

## Secrets (jamais dans le dépôt)

À renseigner dans GitHub → Settings → Environments (`staging`, `production`) :

| Nom                                                         | Type      | Usage                                |
| ----------------------------------------------------------- | --------- | ------------------------------------ |
| `SUPABASE_ACCESS_TOKEN`                                     | secret    | CLI Supabase (migrations, fonctions) |
| `SUPABASE_DB_PASSWORD`                                      | secret    | `supabase db push`                   |
| `SUPABASE_PROJECT_REF`                                      | variable  | identifiant du projet                |
| `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` | variables | publiques, embarquées dans l'app     |
| `VERCEL_TOKEN`                                              | secret    | déploiement web                      |
| `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`                        | variables | projet Vercel                        |
| `EXPO_TOKEN`                                                | secret    | builds EAS                           |

La clé `service_role` et la clé Anthropic vivent uniquement dans les secrets des Edge Functions
(`supabase secrets set`), jamais côté client ni dans GitHub Actions.

Tant que ces valeurs sont absentes, le workflow staging se termine sans rien déployer (avertissement).

## Région

Supabase : Francfort (`eu-central-1`) ou Paris (`eu-west-3`). Vercel : `cdg1`. Données de santé
hébergées dans l'UE (Phase 0 § RGPD).
