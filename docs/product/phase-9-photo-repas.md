# Phase 9 — Photo de repas

Référence : cahier des charges V2 § 7.1 (saisie par photo) ; dossier Phase 0 § 13.4 (photo de
repas), tableau de conservation (photos de repas : consentement, 30 jours) et roadmap (Phase 9 :
correction en 2 gestes, aucun enregistrement sans validation ; jalon bêta privée).

Règle de l'architecture : **le modèle d'IA reconnaît et estime, la base fournit les valeurs, le
moteur calcule, l'utilisateur décide**. Le modèle ne donne jamais de calories ni de macros.

## Parcours

| Écran                                         | Contenu                                                                                                                                         |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Photo du repas (`/nutrition/photo`)           | activation (consentement `photos`, avertissement Gemini), choix du repas, « Prendre une photo » / « Choisir une photo », analyse (10 à 20 s)      |
| Correction (`/nutrition/photo/[id]`)          | photo, description, questions du modèle (« As-tu ajouté de l'huile ? »), lignes reconnues, total calculé, « Ajouter au journal », « Écarter »    |
| Mes photos de repas (`/nutrition/photos`)     | historique : vignette, repas, date, état (à valider, ajoutée au journal, écartée) ; une photo validée renvoie vers ses saisies                    |
| Accès                                         | saisie rapide (+) « Photo », bouton « Photo du repas » de l'écran Ajouter                                                                       |

**Correction en deux gestes** : toucher une ligne, puis choisir un autre aliment proposé, une autre
quantité (fourchette du modèle : moitié, basse, estimée, haute, une fois et demie) ou « Retirer ».
« Autre aliment… » et « Ajouter un aliment oublié » ouvrent la recherche habituelle.

**Aucun enregistrement sans validation** : l'analyse est gardée « à valider » ; rien n'entre au
journal avant « Ajouter au journal » (RPC `confirm_meal_photo`, une transaction). Les saisies sont
tracées `source_type = ai_estimate`, `validation_status = validated`, liées à la photo
(`food_entries.photo_analysis_id`).

## Fonctionnement

1. L'app réduit la photo sur l'appareil (1 280 px, JPEG 70 %, sans métadonnées) et l'envoie à
   l'Edge Function `meal-photo` (JWT de l'utilisateur).
2. Contrôles : session, consentement `photos`, clé présente et analyse non coupée, 20 photos par
   jour (`PHOTO_DAILY_LIMIT`), type et taille de l'image (4 Mo au plus).
3. Dépôt dans le bucket privé `meal-photos/<utilisateur>/<analyse>.jpg` (clé serveur).
4. Reconnaissance (`meal_photo.recognition` 1.0.0, `packages/ai-engine/src/meal-photo`) : sortie
   JSON imposée (aliments, termes de recherche, grammes et fourchette, confiance, produit emballé
   et marque, questions), revalidée et bornée par Zod.
5. Correspondance : `search_foods` avec le jeton de l'utilisateur (ses aliments puis CIQUAL),
   terme par terme ; produit emballé avec marque lisible et absent de ses aliments : recherche
   Open Food Facts (2 requêtes par photo au plus). Choisi et validé, un produit Open Food Facts
   devient un aliment personnel (valeurs de l'étiquette), comme après un scan.
6. Enregistrement de l'analyse, de l'usage (`ai_usage`, `coach = 'photo'`) et du journal d'audit
   (`meal_photo.analyzed`, puis `meal_photo.validated`).

Fournisseur : le même que les coachs (`COACH_PROVIDER`, `GEMINI_API_KEY`). Gemini Flash-Lite par
défaut (Flash est souvent surchargé sur l'offre gratuite), puis Flash en repli ; `PHOTO_MODEL` et
`PHOTO_FALLBACK_MODELS` pour en fixer d'autres. Avec Claude : `claude-sonnet-5-5` par défaut.
`PHOTO_DISABLED=true` (ou `COACH_DISABLED=true`) coupe l'analyse sans redéployer.

## Confidentialité et conservation

- Offre gratuite Gemini : selon les conditions de Google, les images peuvent être conservées et
  relues par des personnes pour améliorer leurs produits. L'écran d'activation le dit ; à
  réserver à la bêta privée, avant de passer à une offre payante (Gemini payant ou Claude).
- Photo lisible par son seul propriétaire (politique Storage), pendant 30 jours sauf « Garder la
  photo ». Les photos expirées sont supprimées à chaque nouvelle analyse de l'utilisateur, et
  deviennent illisibles dès le 31ᵉ jour même avant leur suppression physique.
- Retrait du consentement `photos` (Profil › Paramètres) : l'app supprime les fichiers, la base
  efface les analyses (`photos.erased`) ; les repas déjà notés restent au journal.
- « Supprimer la photo et l'analyse » depuis l'historique.

## Écarts assumés

- Pas de tâche planifiée pour les photos expirées d'un utilisateur inactif : elles sont
  illisibles mais restent stockées jusqu'à sa prochaine analyse. Tâche quotidienne à ajouter
  avant l'ouverture publique.
- Pas de portion nommée dans la correction : les quantités sont en grammes (ou ml) ; la saisie
  peut être ajustée ensuite depuis le journal.
- Évaluation de la reconnaissance sur un jeu de photos : à faire pendant la bêta avec les retours
  (taux de lignes corrigées, écarts de grammes).
