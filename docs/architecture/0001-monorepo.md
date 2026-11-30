# ADR 0001 — Monorepo pnpm + Turborepo

Date : 30/11/2026 · Statut : accepté

**Contexte.** Web, iOS et Android partagent écrans, types, schémas et moteurs de calcul.

**Décision.** pnpm workspaces (`node-linker=hoisted`, le plus fiable avec Metro) et Turborepo pour
orchestrer lint, typecheck, tests et build. Les packages internes sont consommés en source TypeScript
(pas d'étape de build) : Metro, Vitest et Deno les lisent directement.

**Règle de dépendance.** apps → packages, jamais l'inverse. Les moteurs n'importent que `domain` et
`shared` ; `ai-engine` n'est jamais une dépendance d'une app. Contrôlé par `scripts/check-deps.mjs`
et par ESLint (imports interdits, `Math.random` et `Date.now` interdits dans les moteurs).

**TypeScript strict** partout (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` dans les packages).
