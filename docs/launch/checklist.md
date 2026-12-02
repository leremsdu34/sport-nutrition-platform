# Ouverture publique : liste de contrôle

État au 2 décembre 2026. ✅ fait dans le dépôt, ⬜ à faire, 👤 seul l'éditeur peut le fournir.

## Informations à fournir 👤

| Variable (GitHub → Environments → production, et staging) | Contenu                                                                          |
| --------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_LEGAL_PUBLISHER`                             | nom et prénom, ou raison sociale (et forme, capital, RCS/SIREN pour une société) |
| `EXPO_PUBLIC_LEGAL_ADDRESS`                               | adresse postale de l'éditeur                                                     |
| `EXPO_PUBLIC_PRIVACY_CONTACT`                             | e-mail dédié aux questions et droits RGPD, relevé régulièrement                  |
| `COACH_PROVIDER`                                          | `gemini` ou `anthropic`, explicite (nommé dans les textes)                       |

Ces valeurs sont publiques (embarquées dans l'app et le site). Elles prennent effet au prochain
déploiement web et au prochain build EAS ; sans elles, les textes renvoient à « la fiche de l'app »
et le déploiement de production affiche un avertissement.

Autres éléments : compte développeur Google Play (personnel ou organisation, date de création),
compte de démonstration pour les examinateurs, domaine éventuel.

## Textes légaux

- ✅ Responsable du traitement, contact et délai de réponse (un mois) dans la politique.
- ✅ Transferts hors UE du fournisseur d'IA, sous-traitants, absence de décision automatisée,
  droits d'opposition, de limitation et directives post-mortem.
- ✅ Conditions d'utilisation complétées : avertissement médical, limites de l'IA, compte et
  contenu, responsabilité, évolution, droit français, mentions légales (éditeur, hébergeurs).
- ✅ Version des textes passée à 1.1 : chaque compte existant les accepte de nouveau.
- ✅ Page publique de suppression du compte (`/suppression-compte`), exigée par Google Play.
- ⬜ **Relecture par un juriste** (ou un service de conformité RGPD). Les textes sont un
  brouillon rédigé sans avis juridique ; points à faire valider en priorité : âge minimum et
  consentement des mineurs aux données de santé, clause de responsabilité, mentions légales.
- ⬜ Vérifier l'adresse de Vercel Inc. et ajouter celle de Supabase si le juriste le demande.

## Conformité RGPD avant d'accueillir du public

- ⬜ **Offre payante du fournisseur d'IA** (Gemini payant, ou Anthropic) : l'offre gratuite de
  Gemini est réservée aux tests et la politique affirme que le fournisseur n'entraîne pas ses
  modèles sur les données. Bloquant.
- ⬜ Accepter les contrats de sous-traitance (art. 28) : Supabase (DPA dans le tableau de bord),
  Vercel (DPA), fournisseur d'IA.
- ⬜ AIPD (analyse d'impact) : données de santé, profilage par IA ; la CNIL l'exige pour ce type
  de traitement. Le registre (`docs/security/registre.md`) en est la base.
- ⬜ Durée des comptes inactifs (par exemple 3 ans) avec e-mail de prévenance, puis automatisation.
- ⬜ Boîte de contact RGPD : procédure de réponse (vérifier l'identité par l'adresse du compte,
  supprimer via le tableau de bord Supabase si la personne n'a plus accès à l'app).

## Google Play

- ⬜ Fiche, formulaires et déclarations : [`play-store.md`](play-store.md).
- ⬜ Image de présentation 1 024 × 500 et captures sur un build de production.
- ⬜ Déclaration Health Connect (examen Google, prévoir plusieurs jours).
- ⬜ Test fermé 12 testeurs × 14 jours si compte personnel récent.
- ⬜ Build `production` (AAB) puis envoi (`eas submit`) sur la piste de test fermé.

## Décision ouverte

Âge minimum : 15 ans aujourd'hui (âge du consentement numérique en France). Recommandation :
**18 ans** pour l'ouverture, plus simple à justifier pour des objectifs caloriques et des données
de santé, et cohérent avec le public cible « 18 ans et plus » de Google Play.
