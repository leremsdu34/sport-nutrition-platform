# Tandem — sport, nutrition, récupération et coaching IA

Application web, iOS et Android (nom de travail **Tandem**) : un coach sportif et un coach alimentaire
coordonnés par un moteur central. Le moteur métier calcule, Claude interprète et propose,
le moteur central contrôle, l'utilisateur décide.

## Démarrer en local

Prérequis : Node 22 (`.nvmrc`), pnpm 10, Docker (pour Supabase local).

```bash
pnpm install
pnpm db:start                 # Supabase local (Postgres, Auth, Studio) ; affiche l'URL et la clé anon
cp apps/mobile/.env.example apps/mobile/.env.local   # puis coller l'URL et la clé anon
pnpm dev                      # Expo : w = web, i = iOS, a = Android
```

| Commande                                     | Rôle                                                      |
| -------------------------------------------- | --------------------------------------------------------- |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | qualité (Turborepo, tous les packages)                    |
| `pnpm check-deps`                            | règle de dépendance apps → packages, moteurs purs         |
| `pnpm db:reset`                              | rejoue migrations + seed                                  |
| `pnpm db:test`                               | tests pgTAP (RLS) via Supabase CLI                        |
| `./scripts/test-db-local.sh`                 | mêmes tests pgTAP sans Docker (PostgreSQL + pgTAP locaux) |
| `pnpm db:types`                              | régénère les types TypeScript de la base                  |

## Structure

```
apps/mobile     App Expo Router universelle (iOS, Android, web)
apps/web        Export web de apps/mobile, déployé sur Vercel (région Paris)
packages/
  ui            Design system : tokens.ts (source unique), preset NativeWind, composants
  domain        Types métier, énumérations de traçabilité, contrat des moteurs
  validation    Schémas Zod partagés (client, Edge Functions, sorties IA)
  shared        Result, arrondis, logger sans données personnelles
  *-engine      Moteurs déterministes purs (nutrition, training, recovery, body-composition)
  coach-coordination, ai-engine, integrations, api-client
supabase/
  migrations    SQL versionné, RLS sur toutes les tables
  tests         pgTAP : isolation entre utilisateurs, garde-fous globaux
  functions     Edge Functions (Deno)
docs/           ADR, base de données, sécurité, environnements
```

## Environnements

`development` (local), `staging` (déployé automatiquement à chaque push sur `main`),
`production` (déploiement manuel approuvé). Voir [docs/architecture/environments.md](docs/architecture/environments.md).

## Règles

- Aucun secret dans le dépôt (gitleaks en CI). Seules les variables `EXPO_PUBLIC_*` vont dans l'app.
- Toute nouvelle table : RLS + politique + test pgTAP A/B (la CI échoue sinon).
- Les moteurs n'importent ni Supabase, ni React, ni l'IA ; Claude n'est appelé que côté serveur.
