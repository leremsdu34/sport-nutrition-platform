// Lint des packages (l'app Expo a sa propre config : apps/mobile/eslint.config.js).
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const ENGINES = [
  'nutrition-engine',
  'training-engine',
  'recovery-engine',
  'body-composition-engine',
  'coach-coordination',
];

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', 'apps/**', 'supabase/functions/**', '**/*.js'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Les moteurs restent purs : ni I/O, ni Supabase, ni React, ni IA.
    files: ENGINES.map((e) => `packages/${e}/src/**/*.ts`),
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            'node:*',
            'fs',
            'path',
            'react',
            'react-native',
            '@supabase/*',
            '@anthropic-ai/*',
            '@tandem/ai-engine',
            '@tandem/api-client',
            '@tandem/ui',
          ],
        },
      ],
      'no-restricted-globals': ['error', 'fetch'],
      // Déterminisme : à entrées identiques, résultats identiques.
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random' },
        { object: 'Date', property: 'now' },
      ],
    },
  },
);
