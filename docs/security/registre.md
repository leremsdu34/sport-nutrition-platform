# Registre des traitements (RGPD art. 30) — brouillon

Responsable du traitement : éditeur de Tandem (identité et contact à compléter avant le
lancement public, `EXPO_PUBLIC_PRIVACY_CONTACT`).

| Traitement                           | Données                                                                            | Base légale                    | Destinataires / sous-traitants              | Conservation                                                            |
| ------------------------------------ | ---------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------- | ----------------------------------------------------------------------- |
| Compte et authentification           | e-mail, mot de passe (haché), sessions                                             | contrat                        | Supabase (UE)                               | durée du compte                                                         |
| Profil, objectifs, préférences       | prénom, date de naissance, taille, niveau, sports, alimentation                    | contrat                        | Supabase (UE)                               | durée du compte                                                         |
| Suivi sport, nutrition, récupération | séances, repas, check-ins, programmes, plans                                       | contrat                        | Supabase (UE)                               | durée du compte                                                         |
| Données de santé                     | poids, composition, mensurations, blessures, douleurs, allergies, FC, VFC, sommeil | consentement explicite (9.2.a) | Supabase (UE)                               | durée du compte ; effacées au retrait de l'accord                       |
| Imports santé                        | résumés d'activités et de mesures (Health Connect, Apple Santé, FIT/TCX)           | consentement (source + santé)  | Supabase (UE) ; fichiers lus sur l'appareil | durée du compte ; suppression au choix à la révocation                  |
| Coachs IA                            | profil minimisé, messages, mémoire, documents envoyés                              | consentement                   | Supabase (UE), fournisseur d'IA             | 12 mois sans activité ; documents non envoyés 24 h ; effacés au retrait |
| Photos de repas                      | photo, analyse                                                                     | consentement                   | Supabase (UE), fournisseur d'IA             | photo 30 jours sauf si gardée ; effacées au retrait                     |
| Preuve des consentements             | type, version, date, accordé/retiré                                                | obligation légale (art. 7.1)   | Supabase (UE)                               | durée du compte                                                         |
| Journal d'audit                      | action, table, compteurs (jamais le contenu)                                       | intérêt légitime (sécurité)    | Supabase (UE)                               | 12 mois ; anonymisé à la suppression du compte                          |
| Événements techniques                | type d'événement, sans contenu                                                     | contrat                        | Supabase (UE)                               | 90 jours après traitement                                               |
| Demandes RGPD                        | type, statut, dates                                                                | obligation légale              | Supabase (UE)                               | 12 mois ; effacées avec le compte                                       |
| Site web                             | journaux techniques de l'hébergeur                                                 | intérêt légitime               | Vercel (région Paris)                       | selon l'hébergeur                                                       |
| Recherche par code-barres            | code-barres seul                                                                   | contrat                        | Open Food Facts                             | aucune côté Tandem                                                      |
| Météo du résumé du matin             | ville cherchée, coordonnées arrondies (ville ou position approx., sur le téléphone) | contrat                        | Open-Meteo                                  | aucune côté Tandem                                                      |

Fournisseur d'IA : Gemini (Google, offre gratuite réservée aux tests) ou Claude (Anthropic) selon
`COACH_PROVIDER` ; si `COACH_LIGHT=true`, Groq (États-Unis) et Cloudflare Workers AI pour les
questions courantes du coach (jamais les photos ni les documents). Appel uniquement depuis les Edge Functions, jamais depuis l'app.

Droits : export JSON et suppression du compte dans l'app (Profil → Mes données), rectification
dans chaque écran, retrait des accords dans Paramètres et Santé et contraintes.

Durées appliquées dans le code : `RETENTION` (`packages/domain/src/privacy.ts`), tâche quotidienne
`run_daily_maintenance()` et Edge Function `maintenance`.
