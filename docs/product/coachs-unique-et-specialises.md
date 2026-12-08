# Coach unique et coachs spécialisés (08/12/2026)

Demande de Remi : ne plus avoir à choisir entre deux coachs, et pouvoir échanger avec le coach
sans quitter l'écran.

| Où                                             | Coach       | Spécialité                                    | Edge Function     |
| ---------------------------------------------- | ----------- | --------------------------------------------- | ----------------- |
| Onglet Coach                                   | `global`    | alimentation et entraînement réunis           | `coach-global`    |
| Écran Nutrition (carte « Ton coach IA »)       | `nutrition` | nutrition du sport, compétent en entraînement | `coach-nutrition` |
| Écran Sport (carte « Ton coach entraînement ») | `sport`     | entraînement, compétent en nutrition du sport | `coach-sport`     |

- Les trois coachs partagent les outils (même code serveur, mêmes contrôles) ; le coach `global`
  a tous les outils des deux, son profil réunit les deux lectures.
- Une conversation ouverte depuis l'Accueil (« En parler ») reste avec son coach ; toute
  nouvelle conversation de l'onglet Coach va au coach `global`.
- Cartes Nutrition et Sport : questions et réponses dans la carte. L'échange sur une journée
  est une conversation titrée « Journée du … » (champ `day` de la requête), retrouvée par la
  carte ; un jour passé se discute aussi depuis l'écran Nutrition.
- Bilan de la journée (écran Nutrition) : `preset: daily_review`, `screen: nutrition`, `day` ;
  le coach lit `get_meal_analysis` de ce jour (repas, objectifs par macro, séances avec heure et
  type) et répond en trois parties : Objectifs, Entraînement, À améliorer (aliments et grammes).
- Accueil : bouton « Relancer l'analyse » sur chaque synthèse, jusqu'à 8 versions par jour
  (l'actualisation automatique s'arrête à 4).
- Prompts : `coach.global_prompt` 1.0.0, `coach.nutrition_prompt` 1.7.0,
  `coach.sport_prompt` 1.7.0, `coach.meal_analysis` 1.2.0 (migration
  `20261220203000_coach_global.sql`).
