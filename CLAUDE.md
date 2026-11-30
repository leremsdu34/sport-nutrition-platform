# Instructions pour Claude Code

- Langue du produit et des docs : français. Ton du coach : tutoiement par défaut.
- Spécifications de référence : cahier des charges V2, dossier Phase 0, spec design Phase 1 (docs/product).
- Avant de déclarer une tâche finie : `pnpm check-deps && pnpm turbo run lint typecheck test`,
  et `./scripts/test-db-local.sh` (ou `pnpm db:test`) si une migration change.
- Expo SDK 58 : ne pas se fier à la mémoire pour les API Expo ; installer les modules natifs
  aux versions de `node_modules/expo/bundledNativeModules.json`.
- Couleurs : uniquement via les jetons de packages/ui/src/tokens.ts (classes NativeWind).
- Base : nouvelle migration horodatée dans supabase/migrations, jamais modifier une migration poussée.
- Ne jamais committer de secret ; ne jamais utiliser la clé service_role côté client.
