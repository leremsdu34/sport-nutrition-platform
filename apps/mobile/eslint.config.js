const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*', '.expo/*'] },
  {
    rules: {
      // Claude n'est appelé que côté serveur : interdit d'importer le moteur IA dans l'app.
      'no-restricted-imports': ['error', { patterns: ['@tandem/ai-engine', '@anthropic-ai/*'] }],
    },
  },
]);
