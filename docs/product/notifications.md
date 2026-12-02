# Notifications et tâches planifiées

Référence : cahier des charges V2 § 16 (notifications) ; dossier Phase 0, tableau de conservation.
Module annoncé par les phases 3, 5, 7, 8 et 9 (« rappels », « bilans programmés », « tâche
quotidienne à ajouter avant l'ouverture publique »).

Deux volets : des **rappels programmés sur le téléphone** et une **tâche quotidienne côté
serveur**.

## Rappels sur le téléphone

Notifications **locales** (`expo-notifications`) : programmées par l'app sur le téléphone, sans
service push, sans jeton d'appareil ni compte Firebase. Aucun contenu ne quitte le téléphone pour
afficher un rappel.

Calcul pur et testé : `planReminders` (`@tandem/domain/reminders.ts`). L'app
(`features/notifications`) relit les réglages et les données du jour, efface les rappels Tandem
déjà programmés et reprogramme les **7 prochains jours** :

- à l'ouverture de l'app et à chaque retour sur l'app ;
- 3 secondes après chaque enregistrement (check-in, repas, séance, réglages) ;
- jamais pour un utilisateur qui n'ouvre plus l'app depuis une semaine (plus rien de programmé).

| Rappel                           | Quand                           | Condition                                                           | Ouvre                |
| -------------------------------- | ------------------------------- | ------------------------------------------------------------------- | -------------------- |
| Check-in du matin                | heure du matin (8 h par défaut) | `notify_checkin`, consentement santé, check-in pas encore fait      | Check-in             |
| Au programme : séance du jour    | heure du matin                  | `notify_training`, séance prévue ce jour (le check-in s'y ajoute)   | Check-in, ou Sport   |
| Un point à vérifier aujourd'hui  | heure du matin                  | alerte de coordination ouverte « warning » ce jour                  | Accueil              |
| Comment s'est passée ta séance ? | heure du soir (20 h 30)         | `notify_training`, activité du jour sans ressenti (RPE)             | l'activité           |
| Séance faite ?                   | heure du soir                   | `notify_training`, séance prévue pas encore enregistrée             | la séance prévue     |
| Ton journal du jour              | heure du soir                   | `notify_nutrition`, rien de noté aujourd'hui                        | Nutrition            |
| Ta semaine est bouclée           | 18 h, dernier jour de semaine   | `notify_weekly_review` (dimanche, ou samedi si semaine au dimanche) | Bilan (Récupération) |

Règles :

- Le texte d'un rappel ne contient aucune mesure de santé : seulement le nom des séances, le titre
  d'une alerte de coordination et des rappels d'action.
- Heures dans le fuseau du profil (`zonedTimeToEpoch`, heure d'été comprise).
- Au plus deux rappels le matin, deux le soir, et le bilan le dernier jour de la semaine.
- Autorisation demandée une fois, à la première ouverture après connexion ; ensuite depuis
  Profil › Paramètres › Rappels (bouton « Autoriser », ou « Ouvrir les réglages du téléphone » si
  les notifications sont bloquées). Canal Android « Rappels », réglable dans le téléphone.
- Déconnexion : les rappels programmés sont effacés.
- Version web : pas de rappel (les réglages valent pour le téléphone).

Réglages (`user_preferences`) : `notify_checkin`, `notify_training`, `notify_nutrition`,
`notify_weekly_review` (existants), `reminder_morning` (5 h–11 h 59) et `reminder_evening`
(17 h–22 h 59).

Build : `expo-notifications` est un module natif. La version de l'app passe à 0.3.0 : il faut un
nouveau build EAS (une mise à jour OTA ne cible pas les builds 0.2.0).

## Tâche quotidienne (serveur)

`public.run_daily_maintenance()`, planifiée par **pg_cron** chaque jour à 03:15 UTC :

1. alertes de coordination ouvertes dont la date est passée (avec un jour de marge pour les
   fuseaux) → « expirée » ;
2. documents du coach jamais envoyés, de plus de 24 heures → effacés ;
3. appel (**pg_net**) de l'Edge Function **`maintenance`**, qui supprime les photos de repas de
   plus de 30 jours non gardées, pour tous les utilisateurs (fichier du Storage par l'API,
   analyse marquée « photo supprimée » ; les repas notés restent au journal). Par lots de 200,
   2 000 au plus par jour ; le reste passe le lendemain.

Ces purges existaient déjà, mais seulement quand l'utilisateur relançait une analyse : un
utilisateur inactif gardait ses photos expirées (illisibles) dans le Storage.

Sécurité de l'appel :

- La fonction `maintenance` n'accepte pas de JWT (`verify_jwt = false`, `config.jsonc`) : elle
  vérifie elle-même le jeton de l'appel avec `public.verify_maintenance_token` (réservée à
  `service_role`), comparé au secret `tandem_maintenance_token` du **Vault**, créé au hasard par la
  migration (jamais dans le dépôt).
- L'URL du projet est dans le Vault (`tandem_project_url`), posée à chaque déploiement par
  `scripts/set-project-url.sh` (workflows staging et production). Sans elle, les étapes 1 et 2
  tournent quand même.
- `MAINTENANCE_DISABLED=true` (secret de la fonction) coupe la purge sans redéployer.

Vérifier en production (éditeur SQL Supabase) :

```sql
select * from cron.job where jobname = 'tandem-daily-maintenance';
select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
select public.run_daily_maintenance();  -- lancement à la main
```

## Écarts et suites

- Pas de notification **push** envoyée par le serveur : une alerte de coordination créée la nuit
  ou un message d'un coach n'arrive pas tant que l'app n'a pas été ouverte. Le push demande un
  projet Firebase (FCM) relié au build EAS, une table des jetons d'appareil et un envoi par la
  tâche quotidienne : à faire si le besoin se confirme pendant la bêta.
- Le journal alimentaire noté sur le web n'efface le rappel du soir qu'à la prochaine ouverture de
  l'app sur le téléphone.
- Pas d'heures silencieuses ni de rappel « une heure avant la séance » : les heures du matin et
  du soir sont réglables.
