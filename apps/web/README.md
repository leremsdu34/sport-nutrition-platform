# @tandem/web

La version web n'a pas de code propre : c'est l'export web de `apps/mobile` (Expo Router + React Native Web),
pour que web, iOS et Android partagent exactement les mêmes écrans (ADR 0002).

- `pnpm --filter @tandem/web build` produit `dist/`.
- Vercel : _Root Directory_ = `apps/web`, région `cdg1` (Paris).
