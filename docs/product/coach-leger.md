# Coach léger (IA gratuite pour les questions courantes)

Demande de Remi du 01/01/2027 : une IA gratuite dédiée à l'entraînement et à la nutrition, pour
solliciter moins Gemini et rendre les échanges plus fluides. 0 € par mois, hébergée, réversible.

## Pourquoi pas le coach complet sur Groq ou Cloudflare

Le coach complet envoie à chaque appel son manuel et plus de vingt outils (environ 58 000 caractères).
Groq gratuit refuse au-delà de 8 000 jetons par minute (erreur 413) et Cloudflare répond lentement.
Le coach léger inverse le travail : l'application choisit et lit les données utiles, sans IA, puis
envoie une question courte (1 500 à 5 000 jetons par appel).

## Ordre de réponse

Pour un message tapé sur la journée du jour, sans document ni séance analysée :

1. **Calcul, sans IA** (`light-coach/instant.ts`) : reste du jour, séance prévue, repas notés.
2. **Modèle gratuit** (`plan.ts`, `turn.ts`) : questions courantes et idées de repas.
3. **Coach complet (Gemini)** : bilans, analyses de séance, records, programmation, objectifs, mémoire,
   santé, documents, jour passé, repas avec régime ou allergie. Il reprend aussi toute réponse légère
   en panne, vide ou aux chiffres invérifiables ; rien de cette réponse n'a été affiché.

Les synthèses automatiques et les boutons de bilan ne passent jamais par le coach léger.

## Activer, désactiver

Variable GitHub `COACH_LIGHT` de l'environnement (staging ou production), puis déploiement :

- `true` : actif, avec les secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` et `GROQ_API_KEY` ;
- toute autre valeur, ou absente : coupé, l'appli se comporte comme avant.

Retour arrière sans déploiement : mettre le secret `COACH_LIGHT` à `false` dans Supabase
(Edge Functions > Secrets), et la variable GitHub de même, sinon le prochain déploiement la remet.
Aucune migration, aucune donnée à reprendre.

`COACH_LIGHT_MODELS` (facultatif) change l'ordre des modèles : `cloudflare:modèle,groq:modèle`.

## Quotas gratuits (relevés le 01/01/2027)

- Cloudflare Workers AI : 10 000 neurones par jour, partagés entre ses modèles.
- Groq : 100 requêtes et 200 000 jetons par jour, 8 000 jetons par minute, pour chaque modèle.

Quota atteint : modèle suivant, puis Gemini. Aucune de ces offres n'est illimitée ; seules les
réponses calculées le sont.

## Données

Groq ne conserve pas les échanges par défaut (journaux techniques possibles 30 jours au plus, à couper
dans ses réglages « Data Controls ») ; Cloudflare n'entraîne pas de modèle avec eux. Les textes de
consentement et de confidentialité de l'appli nomment ces deux services.

## Suivre

`ai_usage.model` vaut `tandem/calcul` pour une réponse sans IA, sinon le nom du modèle. Le journal
« coach timing » donne `light` : `instant`, `light`, `off`, ou le motif du relais.

## Évaluer

Workflow « AI provider evaluations » : un commit contenant `[eval-leger]` lance les cas d'évaluation
(données fictives) sur les modèles gratuits, `[eval-gemini]` la référence Gemini. Aucun déploiement.

## Résultats du 01/01/2027 (données fictives)

- Gemma 4 (Cloudflare), version livrée : 38 questions servies sur les 98 cas, les 60 autres confiées à
  Gemini. 34 réussites ; les 4 échecs viennent d'un nom d'outil attendu par le correcteur, propre au
  coach complet. Réponse du modèle en 3 s (médiane), 16 s au plus.
- Gemini, coach complet, 12 questions : 10 réussites, de 2 à 41 s.
- gpt-oss-120b (Groq) : écarté, il invente des quantités et a conseillé de garder un fractionné à une
  personne épuisée. GLM 4.7 Flash (Cloudflare) : correct, moins fiable que Gemma.
- Qwen 3.8 27B (Groq), secours : 7 réussites sur 7 réponses, 8e cas bloqué par son quota de 1 000 jetons
  de réponse par minute (plafond corrigé depuis). Bon, mais environ une question par minute.
- Consommation moyenne : 54 neurones par question, soit environ 180 questions par jour sur Cloudflare.
