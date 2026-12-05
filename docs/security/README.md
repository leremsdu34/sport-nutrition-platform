# Sécurité — état Phase 3

- Auth Supabase : e-mail + mot de passe (10 caractères, lettres et chiffres), confirmation d'e-mail,
  changement de mot de passe sécurisé, MFA TOTP activable. Lien magique, Apple et Google : avec les comptes développeurs.
- Session mobile dans le trousseau (expo-secure-store, découpée en morceaux), PKCE.
- Le client refuse une clé `service_role` (test). Edge Functions : client créé avec le JWT de l'appelant.
- RLS partout + tests pgTAP ; tables système sans accès client ; consentements et audit append-only.
- Logger qui retire e-mails, jetons, noms et coordonnées (test).
- CI : gitleaks sur tout l'historique, audit des dépendances, en-têtes de sécurité web (Vercel).

## Phase 3 — données de santé du profil

- Données concernées : poids, blessures et douleurs, situation médicale, allergies, intolérances.
- Base légale : consentement explicite `health_data` (art. 9.2.a), recueilli dans l'écran
  « Santé et contraintes » avec une explication claire, avant toute saisie.
- Contrôle en base, pas seulement dans l'interface : la RLS exige le consentement courant pour lire
  ou écrire ces lignes (`public.has_consent`).
- Retrait du consentement : effacement immédiat des données de santé par trigger (art. 7.3 et
  17.1.b), annoncé à l'utilisateur avant confirmation. Les contraintes non médicales restent.
- Journal : chaque écriture de santé laisse une trace `health_data.write` (table, opération,
  catégorie), sans le contenu. Les lectures ne sont pas journalisées en base (pas de trigger de
  lecture) ; les lectures faites par le coach IA sont journalisées par l'Edge Function
  (`coach.data_read`, liste des outils consultés, sans contenu).
- Minimisation : le sexe biologique reste facultatif et n'est demandé que pour les formules qui en
  dépendent ; les exclusions alimentaires par goût sont séparées des allergies.
- Chiffrement : au repos par Supabase (disque). Un chiffrement par colonne (Vault/pgsodium) reste à
  décider avec l'AIPD avant le lancement public.

## Coach IA (Phase 7)

- Clé du fournisseur d'IA (`GEMINI_API_KEY` ou `ANTHROPIC_API_KEY`) uniquement dans les secrets de
  l'Edge Function `coach-nutrition` ; jamais dans l'app (`scripts/check-deps.mjs` interdit
  `@tandem/ai-engine` et `@anthropic-ai/*` dans les apps).
- Offre gratuite Gemini : Google peut utiliser les échanges pour améliorer ses produits (relecture
  humaine possible). Réservée aux tests ; passer à une offre payante (Gemini ou Claude) et mettre
  l'AIPD à jour avant d'ouvrir le coach à de vrais utilisateurs.
- Consentement `ai_coach` vérifié à chaque message ; son retrait efface conversations, propositions
  et mémoire du coach (trigger). Conversations inactives effacées après 12 mois.
- Lectures avec le jeton de l'utilisateur (RLS) : le coach ne voit que ce que l'utilisateur voit ;
  allergies et intolérances seulement avec le consentement santé.
- Écritures (messages, propositions, usage, journal) avec la clé serveur : le client n'a aucun
  droit d'écriture sur ces tables. Une proposition ne s'applique que par la RPC
  `decide_coach_proposal`, appelée par l'utilisateur.
- Sortie du modèle traitée comme une donnée non fiable : entrées d'outils revalidées (Zod),
  propositions recalculées et contrôlées par `@tandem/coach-coordination`, chiffres de la réponse
  vérifiés (`coach.number_check`). Quotas par utilisateur (messages par jour, jetons par mois) et
  interrupteur `COACH_DISABLED`.

## Intégrations santé (Health Connect, Apple Santé, fichiers)

- Lecture des hubs santé ; Tandem n'écrit dans Health Connect que les saisies faites dans Tandem
  (repas, eau, pesées, séances), avec l'autorisation d'écriture Android de chaque type, et rien
  dans Apple Santé.
- Double accord pour les sources synchronisées : consentement d'intégration de la source et
  consentement santé, contrôlés par la base (`import_health_data`), pas seulement par l'écran.
- Une seule voie d'écriture des données importées : la RPC `security definer`, qui filtre toutes
  ses requêtes sur `auth.uid()`, vérifie que l'activité à compléter appartient à l'appelant et
  pose elle-même la provenance. Le client ne peut toujours pas déclarer une mesure.
- Journal : `integration.import` et `integration.data_deleted` (compteurs seulement), écritures
  de santé journalisées comme les autres (`health_data.write`).
- Révocation : retrait du consentement d'intégration (imports refusés), autorisations Android
  révoquées, suppression des données importées au choix ; retrait du consentement santé =
  effacement du sommeil mesuré, de la FC des séances et des mesures.
- Fichiers : lus sur l'appareil, jamais envoyés ni stockés ; seuls les résumés normalisés partent
  vers la base. Taille limitée à 25 Mo, fichier corrompu refusé en entier (CRC).
- Play Store : la publication exigera la déclaration des accès Health Connect dans la Play Console.

### Coach sportif (Phase 8)

Même Edge Function partagée (`coach-sport`), mêmes secrets, quotas, journal `coach.data_read`
(acteur `coach.sport`) et consentement `ai_coach`. Lectures avec le jeton de l'utilisateur : les
mesures de santé (FC de repos, VFC, douleur) ne sont visibles qu'avec le consentement santé. Le
fichier FIT Garmin est créé sur l'appareil, jamais envoyé à un serveur.

### Moteur de coordination (Phase 8)

Edge Function `coordination` : aucune IA, aucune donnée envoyée hors de Supabase. Lectures avec
le jeton de l'utilisateur (RLS, consentement santé respecté) ; écritures de `coordination_alerts`
et de `domain_events` avec la clé serveur. Le client lit ses alertes (RLS) et ne peut les changer
que par `decide_coordination_alert` (security definer, `auth.uid()`, type de journée vérifié).
L'événement `recovery.flag_raised` ne contient que le niveau et le nombre de signaux.

## Module sécurité et RGPD

Détail produit : `docs/product/securite-rgpd.md`. Registre des traitements et durées :
`docs/security/registre.md`.

- Inscription : case « J’accepte les conditions et la politique de confidentialité » obligatoire ;
  la version acceptée part dans les métadonnées d'inscription et le trigger `handle_new_user`
  l'enregistre comme consentements `terms` et `privacy_policy`. Comptes plus anciens ou nouvelle
  version des textes : écran d'acceptation avant l'app (`LegalGate`).
- Accès et portabilité (art. 15 et 20) : RPC `export_my_data()` (security definer, `auth.uid()`),
  toutes les tables liées au compte par clé étrangère vers `auth.users` (les futures tables sont
  incluses d'office), la liste des fichiers stockés et le compte. 5 exports par 24 heures (verrou
  par utilisateur, code `PT429`), chaque export tracé (`privacy_requests`, `privacy.export` sans
  contenu). Le fichier JSON est créé sur l'appareil.
- Effacement (art. 17) : Edge Function `privacy`. Phrase `SUPPRIMER` et mot de passe redonné ; le
  serveur exige une connexion de moins de 10 minutes (`last_sign_in_at`, impossible à falsifier
  côté client). Clé serveur : demande tracée, fichiers du Storage effacés, compte Auth supprimé,
  cascade sur toutes les tables ; ligne anonyme `account.deleted` dans le journal d'audit.
  `PRIVACY_DISABLED=true` pour couper.
- Correctif : un compte avec des données de santé ou des types de journée nutritionnels ne pouvait
  pas être supprimé (les triggers de journal écrivaient une ligne pour un compte en cours de
  suppression). Test pgTAP : un compte rempli dans toutes les rubriques se supprime sans laisser
  une ligne.
- Conservation : la tâche quotidienne purge aussi les événements traités (90 jours), le journal
  d'audit (12 mois, seule exception à l'append-only, réglage local à la transaction), les demandes
  RGPD traitées (12 mois) et les conversations du coach sans activité depuis 12 mois.
- Déconnexion de tous les appareils (`signOut({ scope: 'global' })`) dans Mes données.

### Avant le lancement public

- Renseigner `EXPO_PUBLIC_PRIVACY_CONTACT` (adresse de contact RGPD affichée dans la politique) et
  l'identité de l'éditeur ; faire relire les textes (`apps/mobile/src/features/privacy/policy.ts`).
- AIPD (données de santé à grande échelle) ; décision sur le chiffrement par colonne.
- Offre payante du fournisseur d'IA (voir Coach IA) et contrat de sous-traitance (art. 28) avec
  chaque sous-traitant.
- Comptes inactifs : durée à fixer (par exemple 3 ans sans connexion, avec un e-mail de
  prévenance) ; pas encore automatisé.
