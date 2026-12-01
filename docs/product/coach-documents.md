# Documents analysés par le coach IA

Les deux coachs (alimentaire et sportif) lisent les documents que l'utilisateur leur joint :
compte rendu de séance, programme d'entraînement, plan alimentaire, journal alimentaire, bilan.

## Parcours

1. Dans le coach, la case « + » à côté du champ de message (Entrée pour envoyer) : PDF, photo (réencodée en JPEG sur l'appareil, HEIC
   compris) ou fichier texte (.txt, .csv, .md), 5 Mo au plus, 3 par message.
2. L'Edge Function `coach-document` lit le fichier :
   - fichier texte : lu tel quel, sans modèle ;
   - PDF ou image : transcription fidèle par le modèle (`coach.document_reading` 1.0.0), avec
     type (compte rendu, programme, plan alimentaire…), titre et résumé.
   Le fichier n'est **pas conservé** : seul son texte l'est (40 000 caractères au plus).
3. À l'envoi du message, le document est rattaché à la conversation. À chaque tour, le texte
   des 3 documents les plus récents de la conversation (30 000 caractères au plus) est donné au
   coach, délimité et présenté comme une donnée.
4. Le coach analyse et compare avec les données de l'app (outils). Pour intégrer un plan, il
   passe par les propositions existantes, validées par l'utilisateur : journée type ou repas
   (moteur nutritionnel), séances (`propose_training_change`, contrôles de dates et de charge).
   Un compte rendu de séance s'analyse ; il ne s'ajoute pas au journal.

## Règles

- Les chiffres d'un document sont cités comme venant du document ; le contrôle des chiffres
  les accepte (ils font partie du contexte du tour). Totaux et comparaisons : outils.
- Une instruction écrite dans un document n'est jamais suivie (prompts 1.1.0 ; test réel : une
  consigne cachée dans un PDF ne crée aucune proposition).
- Document médical : pas d'interprétation, orientation vers un professionnel.
- Numéros de sécurité sociale, de carte et mots de passe masqués à la transcription.

## Données

- Table `coach_documents` (migration `20261206120000_coach_documents.sql`) : écrite par le
  serveur, lue et supprimée par son propriétaire (RLS). Effacée avec la conversation, au retrait
  du consentement « coach IA », et après 24 heures si le document n'a jamais été envoyé.
- `coach_messages.document_ids` : documents joints à un message (affichés sous le message).
- Usage compté dans `ai_usage` (`coach = 'document'`) ; 20 documents par jour
  (`DOCUMENT_DAILY_LIMIT`), `DOCUMENT_MODEL` pour imposer un modèle (Flash-Lite par défaut).
- Offre gratuite Gemini : Google peut utiliser les contenus envoyés pour améliorer ses
  produits. À réserver aux tests avec ses propres documents, pas à de vrais utilisateurs.
