# Intégrations santé — montres, Health Connect, Apple Santé, fichiers

Référence : cahier des charges V2 § 13 ; dossier Phase 0 § 10. Détails techniques :
[docs/integrations](../integrations/README.md).

## Ce que l'utilisateur peut faire

| Écran                       | Contenu                                                                                                                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Profil › Sources de données | Health Connect (connecter, synchroniser, gérer les autorisations, déconnecter), Apple Santé (en préparation), fichiers FIT / TCX, priorité des sources, historique des imports |
| Aperçu d'import             | chaque séance avec la décision proposée (ajouter, fusionner, ignorer) et sa raison ; nuits, FC de repos, pesées ; éléments écartés et pourquoi                                 |
| Fiche activité              | provenance : « Mesuré · Health Connect », « Importée de … le … », « Mesures de … » pour une saisie complétée                                                                   |
| Récupération                | la nuit mesurée remplace la durée de sommeil déclarée ; un jour sans check-in avec une nuit mesurée a un état, sans compter comme check-in                                     |

## Règles

- **Le moteur calcule, l'utilisateur décide** : le plan de doublons est proposé, jamais appliqué
  sans confirmation.
- **Provenance** : chaque donnée importée garde sa source, son identifiant externe, son
  application ou appareil d'origine, sa date d'import ; elle est « mesurée » (les calories d'un
  appareil sont « estimées »).
- **Pas de doublon** : réimporter ou resynchroniser ne crée jamais une deuxième séance.
- **Ce qui est déclaré reste déclaré** : effort perçu, fatigue, notes, douleur.
- **Données de santé** : sous consentement, journalisées sans contenu, effacées au retrait.

## Écarts avec le dossier Phase 0

- Branché juste après la Phase 6 au lieu de la Phase 10.
- Pas de file `sync_jobs` ni d'Edge Function de synchronisation : la lecture de Health Connect et
  d'Apple Santé se fait forcément sur le téléphone (API locales) ; le téléphone envoie un lot à la
  RPC `import_health_data`, qui pose la provenance et vérifie tout. Les jetons OAuth
  (`integration_tokens`) viendront avec Garmin / Strava.
- Synchronisation à la demande (« Synchroniser maintenant ») ; la synchronisation en arrière-plan
  demande une autorisation Android supplémentaire, à ajouter après validation sur téléphone.
- Priorité des sources : ordre par défaut affiché ; la personnalisation est prévue en base
  (`data_sources.metric_priorities`, lue par le moteur) mais sans écran d'édition pour l'instant.
- Apple Santé : la VFC (SDNN) n'est pas importée, car elle n'est pas comparable à la rMSSD
  utilisée par les lignes de base de récupération.
