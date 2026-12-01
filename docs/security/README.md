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
  lecture) ; elles le seront côté Edge Functions quand les coachs IA y accéderont (Phase 7).
- Minimisation : le sexe biologique reste facultatif et n'est demandé que pour les formules qui en
  dépendent ; les exclusions alimentaires par goût sont séparées des allergies.
- Chiffrement : au repos par Supabase (disque). Un chiffrement par colonne (Vault/pgsodium) reste à
  décider avec l'AIPD avant le lancement public.

## Intégrations santé (Health Connect, Apple Santé, fichiers)

- Lecture seule des hubs santé ; rien n'est écrit dans Health Connect ni Apple Santé.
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
