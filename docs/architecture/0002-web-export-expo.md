# ADR 0002 — Le web est l'export de l'app Expo

Date : 30/11/2026 · Statut : accepté

**Décision.** Une seule app Expo Router (`apps/mobile`) produit iOS, Android et web.
`apps/web` ne contient que la configuration de déploiement (Vercel, région `cdg1`, en-têtes de sécurité)
et copie l'export statique. Les URLs web sont celles d'Expo Router et servent aussi de liens profonds.

**UI.** NativeWind 4 (Tailwind 3.4) choisi en Phase 1. Le prototype Phase 2 (Accueil, connexion,
navigation 5 onglets / barre latérale) compile pour le web ; les jetons passent par des variables CSS
générées depuis `tokens.ts` (`TandemTheme`), clair et sombre.

**À surveiller.** JS initial web ≈ 500 ko gzip au 30/11/2026, au-dessus du budget de 300 ko
fixé en Phase 1 : à réduire avant la mise en ligne (chargement différé de supabase-js et des polices,
analyse du bundle).
