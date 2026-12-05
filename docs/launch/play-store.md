# Fiche Google Play (brouillon)

Application : `app.tandem.coach` (profil EAS `production`, AAB). Langue par défaut : français (France).
À relire avant envoi ; les réponses aux formulaires décrivent l'app au 2 décembre 2026 et changent
avec elle (une nouvelle autorisation Health Connect, un SDK d'analyse… = formulaires à refaire).

## Textes

| Champ                        | Limite | Texte                                                                       |
| ---------------------------- | ------ | --------------------------------------------------------------------------- |
| Nom                          | 30     | Tandem : sport et nutrition                                                 |
| Description courte           | 80     | Sport et nutrition coordonnés : séances, repas, récupération et coachs IA.  |
| Description complète         | 4 000  | [`play-store-description.txt`](play-store-description.txt) (≈ 1 500 signes) |
| Catégorie                    |        | Santé et remise en forme                                                    |
| Tags                         |        | Nutrition, Entraînement, Suivi de l'activité                                |
| E-mail de contact            |        | `EXPO_PUBLIC_PRIVACY_CONTACT` (affiché publiquement)                        |
| Site web                     |        | URL de production Vercel                                                    |
| Politique de confidentialité |        | `https://<domaine>/confidentialite` (page publique, sans connexion)         |
| Suppression du compte        |        | `https://<domaine>/suppression-compte` (page publique, sans connexion)      |

Domaine actuel : `sport-nutrition-platform-web.vercel.app`. Un domaine à soi (par exemple
`tandem-coach.fr`) fait plus sérieux sur la fiche et dans les e-mails ; il faudra l'ajouter à
`ALLOWED_ORIGINS`.

## Visuels

| Élément               | Format                                     | Source                                                              |
| --------------------- | ------------------------------------------ | ------------------------------------------------------------------- |
| Icône                 | 512 × 512 PNG, 32 bits                     | `apps/mobile/assets/images/icon.png` (agrandir)                     |
| Image de présentation | 1 024 × 500 PNG ou JPEG, sans transparence | à créer : icône + « Ton sport et ton alimentation, enfin d'accord » |
| Captures téléphone    | 2 à 8, 9:16, côté 1 080 px conseillé       | liste ci-dessous                                                    |

Captures proposées (dans l'ordre, données de démonstration, jamais un vrai compte) :

1. Accueil du jour : séance prévue et objectifs nutritionnels ajustés.
2. Semaine du coach sportif (programme).
3. Conversation avec le coach alimentaire et une proposition de repas à valider.
4. Photo de repas analysée, avant correction.
5. Récupération : charge et check-in.
6. Progression du poids et composition corporelle.
7. Mes données : export et suppression (rassure sur la confidentialité).

Les maquettes du dossier du projet (`phase5/`, `phase7/`, `phase8/`, `phase9/`, `composition/`)
servent de repère ; les vraies captures se prennent sur un build de production avec un compte de
démonstration.

## Formulaire « Sécurité des données »

Principe Google : une donnée envoyée à un sous-traitant qui agit pour nous (Supabase, Vercel, le
fournisseur d'IA) est « collectée », pas « partagée ». Open Food Facts ne reçoit qu'un code-barres,
aucune donnée de l'utilisateur.

- Collecte ou partage de données : **Oui**.
- Données chiffrées en transit : **Oui** (HTTPS uniquement).
- Moyen de demander la suppression : **Oui**, dans l'app et via l'URL de suppression.
- Partage avec des tiers : **Aucun**.

| Catégorie Google                           | Donnée Tandem                                                            | Obligatoire ?               | Finalités                          |
| ------------------------------------------ | ------------------------------------------------------------------------ | --------------------------- | ---------------------------------- |
| Infos personnelles → Adresse e-mail        | e-mail du compte                                                         | obligatoire                 | Fonctionnalités, Gestion du compte |
| Infos personnelles → Nom                   | prénom                                                                   | facultatif                  | Fonctionnalités, Personnalisation  |
| Infos personnelles → Autres infos          | date de naissance, taille, niveau, préférences alimentaires              | facultatif                  | Fonctionnalités, Personnalisation  |
| Santé et remise en forme → Santé           | poids, composition, mensurations, blessures, allergies, FC, VFC, sommeil | facultatif (accord)         | Fonctionnalités, Personnalisation  |
| Santé et remise en forme → Remise en forme | séances, activités importées, check-ins, repas                           | obligatoire (cœur de l'app) | Fonctionnalités, Personnalisation  |
| Photos et vidéos → Photos                  | photos de repas                                                          | facultatif (accord)         | Fonctionnalités                    |
| Fichiers et documents                      | documents envoyés aux coachs (plan, programme)                           | facultatif (accord)         | Fonctionnalités                    |
| Messages → Autres messages in-app          | conversations avec les coachs IA                                         | facultatif (accord)         | Fonctionnalités, Personnalisation  |

Non collectés : position, contacts, identifiants de l'appareil, historique web, infos financières,
journaux de plantage et diagnostics (aucun SDK d'analyse ni de suivi d'erreurs), audio. Les
fichiers FIT/TCX sont lus sur l'appareil (seuls les résumés partent, déjà comptés dans « Remise en
forme »).

## Autres déclarations (Contenu de l'application)

- **Applications de santé** : cocher « Activité et remise en forme » et « Nutrition et gestion du
  poids ». Ni dispositif médical, ni fonction clinique.
- **Health Connect** : déclaration à remplir pour chaque autorisation, examinée par Google avant
  publication. Justifications proposées :

  | Autorisation                | Justification                                                     |
  | --------------------------- | ----------------------------------------------------------------- |
  | READ_EXERCISE               | importer les séances réalisées dans le suivi sportif et la charge |
  | READ_HEART_RATE             | intensité des séances importées (zones, charge)                   |
  | READ_DISTANCE               | distance des séances importées                                    |
  | READ_TOTAL_CALORIES_BURNED  | dépense du jour pour ajuster les objectifs nutritionnels          |
  | READ_ACTIVE_CALORIES_BURNED | dépense des séances pour ajuster les objectifs nutritionnels      |
  | READ_ELEVATION_GAINED       | dénivelé des séances importées (charge)                           |
  | READ_RESTING_HEART_RATE     | indicateur de récupération                                        |
  | READ_HEART_RATE_VARIABILITY | indicateur de récupération                                        |
  | READ_SLEEP                  | indicateur de récupération                                        |
  | READ_WEIGHT                 | tendance du poids et besoins nutritionnels                        |

  Lecture seule, rien n'est écrit. Toute nouvelle autorisation (par exemple la masse grasse en
  Phase 10) demande de mettre à jour la déclaration avant le build qui l'utilise.

- **Classification du contenu** (questionnaire IARC) : aucune violence, aucun contenu sexuel, pas
  d'achat, pas de jeu d'argent, pas d'échange entre utilisateurs. Contenu généré par IA : oui.
- **Public cible** : 13-15 ans, 16-17 ans et 18 ans et plus (l'app est ouverte dès 15 ans,
  aucune tranche de moins de 13 ans, donc pas de règlement « Familles »). Indiquer dans la
  description du public que l'app est réservée aux 15 ans et plus.
- **Annonces** : non. **Accès à l'app** : fournir un compte de démonstration (e-mail + mot de
  passe) aux examinateurs, avec des données déjà saisies et les accords donnés.
- **Applications gouvernementales, financières, VPN, actualités** : non concerné.

## Accès en production

Un compte développeur **personnel** créé après le 13 novembre 2023 doit d'abord faire un test
fermé avec au moins 12 testeurs inscrits pendant 14 jours d'affilée, puis demander l'accès à la
production (Play Console → Tableau de bord). Un compte **organisation** (numéro D-U-N-S) n'a pas
cette étape. Prévoir ces deux semaines dans le calendrier.
Source : [Exigences de test pour les nouveaux comptes personnels](https://support.google.com/googleplay/android-developer/answer/14151465),
[Publier une app Health Connect](https://developer.android.com/health-and-fitness/health-connect/publish).
