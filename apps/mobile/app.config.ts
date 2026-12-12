import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Variantes d'environnement : development (local), staging, production.
 * Chaque variante a son identifiant, pour installer les trois côte à côte.
 * Les secrets ne sont jamais ici : seulement des variables EXPO_PUBLIC_* (publiques par nature).
 */
type Variant = 'development' | 'staging' | 'production';
const variant = (process.env.APP_VARIANT ?? 'development') as Variant;

const suffix: Record<Variant, string> = {
  development: '.dev',
  staging: '.staging',
  production: '',
};
const nameSuffix: Record<Variant, string> = {
  development: ' (dev)',
  staging: ' (staging)',
  production: '',
};
const bundleId = `app.tandem.coach${suffix[variant]}`;

/** Projet EAS « tandem » (identifiant public). */
const EAS_PROJECT_ID = '2d9c127d-98c3-4e29-b0cc-15dd9eedbc32';

/**
 * Health Connect (Android) : une autorisation par type de donnée. Lecture : miroir de
 * HC_READ_RECORD_TYPES ; écriture des saisies Tandem : miroir de HC_WRITE_RECORD_TYPES
 * (@tandem/integrations).
 */
const HEALTH_CONNECT_PERMISSIONS = [
  'READ_EXERCISE',
  'READ_HEART_RATE',
  'READ_DISTANCE',
  'READ_TOTAL_CALORIES_BURNED',
  'READ_ACTIVE_CALORIES_BURNED',
  'READ_ELEVATION_GAINED',
  'READ_RESTING_HEART_RATE',
  'READ_HEART_RATE_VARIABILITY',
  'READ_SLEEP',
  'READ_WEIGHT',
  'READ_BODY_FAT',
  'READ_STEPS',
  'WRITE_EXERCISE',
  'WRITE_TOTAL_CALORIES_BURNED',
  'WRITE_DISTANCE',
  'WRITE_NUTRITION',
  'WRITE_HYDRATION',
  'WRITE_WEIGHT',
  'WRITE_BODY_FAT',
].map((p) => `android.permission.health.${p}`);

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: `Tandem${nameSuffix[variant]}`,
  slug: 'tandem',
  // 0.2.0 : modules natifs ajoutés (Health Connect, sélecteur de fichiers) ; 0.3.0 : rappels
  // (expo-notifications) ; 0.4.0 : Health Connect, pas et écriture des saisies (nouvelles
  // autorisations Android). La version d'exécution suit la version de l'app : une mise à jour OTA
  // ne cible jamais un build sans ces modules.
  version: '0.4.0',
  orientation: 'default',
  icon: './assets/images/icon.png',
  scheme: variant === 'production' ? 'tandem' : `tandem-${variant}`,
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: bundleId,
    supportsTablet: true,
    config: { usesNonExemptEncryption: false },
  },
  android: {
    package: bundleId,
    // Icône Tandem (pomme, haltère, mètre ruban) : fond du disque clair #E1F1EE.
    adaptiveIcon: {
      backgroundColor: '#E1F1EE',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    permissions: HEALTH_CONNECT_PERMISSIONS,
    // Météo du résumé du matin : position approximative seulement (jamais la position précise).
    blockedPermissions: ['android.permission.ACCESS_FINE_LOCATION'],
  },
  web: {
    output: 'single',
    bundler: 'metro',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    'expo-font',
    [
      'expo-camera',
      {
        cameraPermission:
          'Tandem utilise l’appareil photo pour lire le code-barres d’un produit alimentaire et, si tu le demandes, photographier ton repas pour l’analyser.',
        microphonePermission: false,
        recordAudioAndroid: false,
      },
    ],
    [
      'expo-image-picker',
      {
        photosPermission:
          'Tandem te laisse choisir la photo d’un repas pour estimer son contenu. Seule la photo choisie est envoyée.',
        cameraPermission:
          'Tandem utilise l’appareil photo pour photographier ton repas et estimer son contenu, quand tu le demandes.',
        microphonePermission: false,
      },
    ],
    // Rappels : notifications locales programmées sur le téléphone (aucun service push). Icône
    // de la barre d'état : le pictogramme monochrome de l'icône, teinte « piste » (jetons UI).
    [
      'expo-notifications',
      {
        icon: './assets/images/notification-icon.png',
        color: '#2440D6',
        defaultChannel: 'rappels',
      },
    ],
    // Résumé du matin : tâche de fond qui reprogramme les rappels (météo, forme) la nuit.
    'expo-background-task',
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'Tandem utilise ta position approximative pour la météo de ton résumé du matin. Elle reste sur ton téléphone.',
        locationFullAccuracyPermission: false,
        isAndroidBackgroundLocationEnabled: false,
        isIosBackgroundLocationEnabled: false,
        motionUsagePermission: false,
      },
    ],
    // Health Connect : écran de justification des autorisations (lien « politique de
    // confidentialité » de la fenêtre Android) ; le module exige Android 8 (API 26).
    'react-native-health-connect',
    [
      'expo-build-properties',
      {
        android: {
          minSdkVersion: 26,
          // Tâche de fond du résumé du matin (WorkManager) : R8 retire les constructeurs que
          // WorkManager crée par réflexion (base Room WorkDatabase_Impl, InputMerger, Worker),
          // d'où un plantage au démarrage de l'APK de production (12/12/2026, expo/expo#52173).
          extraProguardRules: [
            '-keep class * extends androidx.room.RoomDatabase { <init>(); }',
            '-keep class * extends androidx.work.InputMerger { <init>(); }',
            '-keep class * extends androidx.work.ListenableWorker { <init>(android.content.Context, androidx.work.WorkerParameters); }',
          ].join('\n'),
        },
      },
    ],
    [
      'expo-splash-screen',
      { backgroundColor: '#0E1116', image: './assets/images/splash-icon.png', imageWidth: 200 },
    ],
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
  extra: {
    variant,
    eas: { projectId: EAS_PROJECT_ID },
  },
  runtimeVersion: { policy: 'appVersion' },
  updates: { url: `https://u.expo.dev/${EAS_PROJECT_ID}` },
});
