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

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: `Tandem${nameSuffix[variant]}`,
  slug: 'tandem',
  version: '0.1.0',
  orientation: 'default',
  icon: './assets/images/icon.png',
  scheme: variant === 'production' ? 'tandem' : `tandem-${variant}`,
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: bundleId,
    supportsTablet: true,
    icon: './assets/expo.icon',
    config: { usesNonExemptEncryption: false },
  },
  android: {
    package: bundleId,
    adaptiveIcon: {
      backgroundColor: '#0E1116',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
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
          'Tandem utilise l’appareil photo pour lire le code-barres d’un produit alimentaire. Aucune image n’est enregistrée.',
        microphonePermission: false,
        recordAudioAndroid: false,
      },
    ],
    [
      'expo-splash-screen',
      { backgroundColor: '#0E1116', image: './assets/images/splash-icon.png', imageWidth: 76 },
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
