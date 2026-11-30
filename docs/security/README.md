# Sécurité — état Phase 2

- Auth Supabase : e-mail + mot de passe (10 caractères, lettres et chiffres), confirmation d'e-mail,
  changement de mot de passe sécurisé, MFA TOTP activable. Lien magique, Apple et Google : avec les comptes développeurs.
- Session mobile dans le trousseau (expo-secure-store, découpée en morceaux), PKCE.
- Le client refuse une clé `service_role` (test). Edge Functions : client créé avec le JWT de l'appelant.
- RLS partout + tests pgTAP ; tables système sans accès client ; consentements et audit append-only.
- Logger qui retire e-mails, jetons, noms et coordonnées (test).
- CI : gitleaks sur tout l'historique, audit des dépendances, en-têtes de sécurité web (Vercel).
