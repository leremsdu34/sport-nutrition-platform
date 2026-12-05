# Intégrations santé

Référence : cahier des charges V2 § 13 (intégrations, normalisation, doublons, priorité des
sources, autorisations) ; dossier Phase 0 § 10. Branchement avancé juste après la Phase 6 (prévu
en Phase 10 au calendrier initial).

## Sources

| Source                  | Plateforme  | État                                                               | Ce qui est lu                                                                               |
| ----------------------- | ----------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Fichiers FIT / TCX      | web, mobile | **opérationnel**                                                   | séances (FIT : sessions, TCX : activités), pesées FIT et masse grasse (balances)            |
| Android Health Connect  | Android     | **code et build prêts ; à valider sur un téléphone** (build EAS)   | séances, FC, distance, calories, dénivelé, FC de repos, VFC, sommeil, poids, masse grasse   |
| Apple Santé (HealthKit) | iOS         | **préparé** : conversion prête et testée, module natif non branché | séances, FC, FC de repos, sommeil, poids (pas la VFC : Apple fournit la SDNN, pas la rMSSD) |
| API Garmin, API Strava  | —           | reportées (accès partenaire payant, Phase 0)                       | —                                                                                           |

Garmin Connect, Samsung Health, Polar, Coros, Suunto… écrivent dans Health Connect ou Apple
Santé : passer par ces hubs couvre la plupart des montres sans contrat partenaire.

Tandem **lit** seulement : rien n'est écrit dans Health Connect ni dans Apple Santé.

## Chaîne d'import

```
source native ou fichier
  → @tandem/integrations : conversion (FIT, TCX, Health Connect, HealthKit) → lot normalisé
  → sanitizeActivity : bornes de la base, valeur hors bornes = inconnue (jamais tronquée)
  → planActivityImport : doublons et priorité des sources → plan proposé
  → écran « Sources de données » : aperçu, l'utilisateur confirme ou change chaque décision
  → RPC import_health_data : provenance posée côté base, appartenance des cibles vérifiée,
    idempotence (source + identifiant externe), historique du lot, événement de domaine
```

Tout le calcul est dans des fonctions pures et testées (`packages/integrations`) ; l'app ne fait
que lire la source et afficher le plan. Rien n'est enregistré avant la confirmation.

### Décodeur FIT

Écrit pour Tandem, sans dépendance (`fit/decoder.ts`) : en-têtes 12 et 14 octets, CRC-16
(en-tête et fichier), définitions petit et gros-boutistes, champs développeur (sautés), en-têtes à
horodatage compressé, fichiers chaînés. Un fichier corrompu (CRC, taille) est refusé en entier.
Messages lus : `file_id`, `session`, `activity`, `weight_scale`. Validé sur des fichiers réels
d'appareils Garmin (non versionnés) et sur des fichiers générés par les tests.

- Identifiant externe : `fit:<numéro de série>-<instant de création>:<rang de session>` ;
  à défaut, empreinte SHA-256 du contenu. Réimporter le même fichier, même renommé, ne crée rien.
- Durée : temps chronométré (pauses exclues), sinon temps écoulé.
- Cadence de course : FIT compte les cycles d'une jambe → × 2 = pas par minute.
- Archive `.zip` (« Exporter l'original » de Garmin Connect) : message clair, à décompresser.

### TCX

Lecture par expressions régulières tolérantes aux espaces de noms (pas de DOMParser sur mobile).
Durée et distance = somme des tours ; FC moyenne pondérée par la durée des tours ; dénivelé avec
hystérésis de 2 m ; cadence de course × 2.

### Health Connect

- Une séance = un `ExerciseSession` ; distance, calories, dénivelé et FC sont pris dans les
  enregistrements **de la même application d'origine** qui tombent dans la séance (pas de double
  comptage si le téléphone compte aussi la distance), sinon dans tous.
- Sommeil : temps endormi = phases léger, profond, paradoxal, non précisé ; jour = jour du réveil
  dans le fuseau de l'utilisateur.
- FC de repos et VFC : une valeur par jour, la médiane des mesures du jour.
- Masse grasse (`BodyFat`, autorisation `READ_BODY_FAT`) : rattachée à la pesée de la **même
  application** la plus proche (10 min au plus), pour que masse grasse et masse maigre se
  calculent sur le poids de la même mesure ; sinon mesure à part, sans poids. Méthode enregistrée
  : `smart_scale` (balance à impédance). Valeurs hors 2 à 70 % écartées avec leur raison.
- Autorisation masse grasse ajoutée après la connexion (comptes connectés avant) : bouton
  « Autoriser la masse grasse » dans Sources de données, qui relit poids et masse grasse sur
  30 jours ; une pesée déjà importée reçoit sa masse grasse (jamais réécrite ensuite).
- Fenêtre : 30 jours à la première synchronisation (Health Connect limite l'historique plus
  ancien sans autorisation dédiée), puis depuis la dernière synchronisation moins 2 jours.

## Doublons et priorité (integrations.activity_dedup 1.0.0)

1. Même source et même identifiant externe → déjà importée, rien n'est refait.
2. Deux séances se recouvrent si l'intersection couvre au moins 50 % de la plus courte et si les
   sports sont compatibles (identiques, ou l'un est « autre »).
3. Recouvrement avec une saisie manuelle → **fusion proposée** : les mesures (durée, distance,
   dénivelé, cadence, calories, FC) remplacent les valeurs déclarées ; l'effort perçu, la fatigue,
   les notes, le sport et la séance prévue restent ceux de l'utilisateur.
4. Recouvrement avec une séance importée d'une autre source → la plus prioritaire l'emporte :
   fichier FIT/TCX › Health Connect › Apple Santé › saisie manuelle. Une source moins prioritaire
   ne fait que compléter les champs vides, ou est ignorée si elle n'apporte rien.
5. Même séance écrite deux fois dans le lot (deux applications) → la plus prioritaire puis la plus
   complète est retenue.

Une séance ignorée ou supprimée reste mémorisée (`activity_imports`) : la synchronisation
suivante ne la recrée pas.

Le sommeil suit la même règle : la nuit mesurée remplace la durée déclarée au check-in
(`applyMeasuredSleep`, `recovery.readiness` 1.1.0) ; la FC de repos et la VFC mesurées
l'emportaient déjà (`mergeMetricsByDay`).

## Consentements, autorisations, révocation

- Health Connect et Apple Santé : consentement d'intégration (`integration_health_connect`,
  `integration_healthkit`) **et** consentement santé (`health_data`), vérifiés par la base.
- Fichier importé à la main : sans consentement santé, la séance est importée mais la FC, le
  sommeil et les pesées sont écartés (et comptés dans le bilan de l'import).
- Autorisations Android : une par type, en lecture et en écriture (`app.config.ts`). L'utilisateur
  choisit le détail dans la fenêtre Android et peut tout retirer dans Health Connect (« Gérer les
  autorisations »).

## Synchronisation Health Connect dans les deux sens

- Automatique à chaque ouverture de l'app et à chaque retour au premier plan (au plus une toutes
  les 2 minutes), sans bouton ; « Synchroniser maintenant » reste disponible. L'état de la
  dernière synchronisation s'affiche dans Sources de données ; une erreur est retentée au
  prochain retour dans l'app.
- Lecture : séances (avec FC, distance, énergie, dénivelé), sommeil, FC de repos, VFC, poids,
  masse grasse, **pas** (agrégat quotidien de Health Connect, sans double comptage entre
  téléphone et montre, stocké dans `recovery_metrics.steps`). Un type illisible n'empêche pas les
  autres.
- Écriture (`health-connect-export.ts`) : repas (un enregistrement Nutrition par aliment noté,
  à l'heure notée ou à l'heure type du repas), eau, pesées et masse grasse, séances saisies à la
  main ou importées d'un fichier — **jamais ce qui vient de Health Connect** (séances liées à un
  import Health Connect, mesures de source `health_connect`). 30 derniers jours, rien dans le futur.
- Pas de doublon : chaque enregistrement porte un identifiant client `tandem:<table>:<id>` et une
  version (date de modification) ; Health Connect remplace l'enregistrement du même identifiant.
  Ce qui a été supprimé dans Tandem est retiré de Health Connect. À l'import, tout enregistrement
  dont l'identifiant client commence par `tandem:` est ignoré (pas d'aller-retour).
- Déconnexion : retrait du consentement d'intégration (la base refuse alors tout import),
  révocation des autorisations Android (effective au prochain redémarrage de l'app, limite de la
  plateforme), et au choix conservation ou **suppression des données importées**
  (`delete_imported_data`) : séances créées supprimées, saisies complétées restaurées.
- Retrait du consentement santé : sommeil mesuré effacé avec les autres données de santé.

## Mise en route

### Android (Health Connect)

1. Build : `Build mobile (EAS)` (GitHub Actions), profil `staging`, plateforme `android`. Expo Go
   ne suffit pas : le module Health Connect est natif. Le build crée une app installable
   (« Tandem (staging) »).
2. Téléphone : Android 14+ (Health Connect intégré) ou l'app Health Connect du Play Store.
   Dans Garmin Connect : Paramètres › Health Connect › autoriser l'écriture.
3. Dans Tandem : Profil › Sources de données › Connecter Health Connect.
4. Publication sur le Play Store (plus tard) : déclarer l'accès aux données de santé dans la
   Play Console (formulaire « Health apps »), avec la politique de confidentialité.

### iOS (Apple Santé) — à faire quand le compte Apple Developer existe

1. Ajouter `@kingstinct/react-native-healthkit` et `react-native-nitro-modules` aux versions
   compatibles avec le SDK Expo du moment, et le plugin `@kingstinct/react-native-healthkit`
   (texte `NSHealthShareUsageDescription` en français, `NSHealthUpdateUsageDescription: false`).
2. Écrire `features/integrations/healthkit.ios.ts` (même contrat que Health Connect) qui lit
   séances, FC, FC de repos, sommeil et poids, puis appelle `normalizeHealthKit` (déjà testée).
3. Remplacer la carte « En préparation » par la connexion, sur le modèle de Health Connect.

## Fichiers

- `packages/integrations/src/` : `fit/decoder.ts`, `fit/activity.ts`, `tcx.ts`, `files.ts`,
  `health-connect.ts`, `healthkit.ts`, `normalize.ts`, `dedupe.ts`, `payload.ts`.
- `packages/api-client/src/integrations.ts` : service (sources, lots, import, suppression).
- `apps/mobile/src/features/integrations/` : adaptateur natif Health Connect
  (`health-connect.android.ts`), sélection de fichiers, parcours d'import, composants.
- `apps/mobile/src/app/(app)/profil/sources.tsx` : écran « Sources de données ».
- `supabase/migrations/20261201120000_health_integrations.sql`, tests
  `supabase/tests/database/07_integrations.test.sql`.
