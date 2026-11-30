# Phase 3 — Profil utilisateur

Référence : cahier des charges V2 § 4 et § 20 (Phase 3 : profil, préférences, objectifs,
contraintes, paramètres).

## Écrans (`apps/mobile/src/app/(app)/profil/`)

| Écran                | Contenu                                                                      |
| -------------------- | ---------------------------------------------------------------------------- |
| Profil (liste)       | complétude du profil, résumé de chaque rubrique, déconnexion                 |
| Informations         | prénom, date de naissance, taille, sexe biologique facultatif, niveau, poids |
| Objectifs            | 9 objectifs, sélection multiple, ordre de priorité, contradictions signalées |
| Sport                | sports pratiqués (niveau, fréquence, durée), jours, créneaux, matériel       |
| Alimentation         | régime, repas et horaires, temps de cuisine, budget, habitudes, goûts        |
| Santé et contraintes | consentement santé, blessures, allergies, intolérances, contraintes de vie   |
| Paramètres           | unités, fuseau, tutoiement, thème, notifications, consentements IA et photos |

Sur mobile, le Profil est hors onglets : on l'ouvre par l'avatar de l'Accueil (spec Phase 1).

## Règles métier

- Stockage en unités SI ; affichage en métrique ou impérial (`packages/domain/src/units.ts`).
- Âge minimal 15 ans (consentement numérique en France).
- Complétude : informations, objectifs, sport et alimentation ; ni le poids ni les contraintes ne
  sont exigés.
- Cohérence des objectifs (`coach-coordination`, `coordination.goal_coherence` 1.0.0) : perte de
  gras + prise de muscle → proposition de recomposition ; maintien + changement de composition →
  avertissement. Le système signale, l'utilisateur décide.
- Les objectifs chiffrés (calories, macros) ne sont pas saisis ici : le moteur nutritionnel les
  calculera en Phase 6, puis les proposera à la validation.

## Hors périmètre de cette phase

- Rappels réels (les préférences de notification sont enregistrées, l'envoi arrive avec le
  calendrier).
- Export et suppression du compte depuis l'app (la table `privacy_requests` existe ; le traitement
  serveur arrive avec la phase sécurité).
- Historique et graphiques du poids (module composition corporelle).
