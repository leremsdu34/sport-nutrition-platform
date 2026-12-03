// Vérifie la règle de dépendance du monorepo (Phase 0 § 4) :
//  * apps → packages, jamais l'inverse ;
//  * les moteurs n'importent que domain, shared (et validation, nutrition-engine pour la coordination) ;
//  * ai-engine interprète les moteurs et la coordination, il ne dépend d'aucune app ;
//  * ai-engine n'est jamais une dépendance d'une app (Claude reste côté serveur).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const deps = (pkg) => Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies });

const rules = {
  shared: [],
  domain: ['@tandem/shared'],
  validation: ['@tandem/domain', 'zod'],
  'nutrition-engine': ['@tandem/domain', '@tandem/shared'],
  'training-engine': ['@tandem/domain', '@tandem/shared'],
  'recovery-engine': ['@tandem/domain', '@tandem/shared'],
  'body-composition-engine': ['@tandem/domain', '@tandem/shared'],
  'coach-coordination': [
    '@tandem/domain',
    '@tandem/shared',
    '@tandem/validation',
    '@tandem/nutrition-engine',
    '@tandem/training-engine',
    '@tandem/recovery-engine',
  ],
  'ai-engine': [
    '@tandem/domain',
    '@tandem/shared',
    '@tandem/validation',
    '@tandem/nutrition-engine',
    '@tandem/coach-coordination',
    '@tandem/training-engine',
    '@tandem/recovery-engine',
    '@tandem/body-composition-engine',
    '@tandem/api-client',
    '@tandem/integrations',
    '@supabase/supabase-js',
    '@anthropic-ai/sdk',
  ],
};

const errors = [];
for (const dir of readdirSync(join(root, 'packages'))) {
  const pkg = read(`packages/${dir}/package.json`);
  for (const d of deps(pkg)) {
    if (d.startsWith('@tandem/') && ['@tandem/mobile', '@tandem/web'].includes(d)) {
      errors.push(`${pkg.name} dépend d'une app (${d})`);
    }
    if (rules[dir] && !rules[dir].includes(d)) {
      errors.push(`${pkg.name} ne doit pas dépendre de ${d}`);
    }
  }
}
for (const dir of readdirSync(join(root, 'apps'))) {
  const pkg = read(`apps/${dir}/package.json`);
  for (const d of deps(pkg)) {
    if (d === '@tandem/ai-engine' || d.startsWith('@anthropic-ai/')) {
      errors.push(`${pkg.name} ne doit pas embarquer ${d} (clé IA côté serveur uniquement)`);
    }
  }
}

if (errors.length) {
  console.error('Règles de dépendance violées :\n- ' + errors.join('\n- '));
  process.exit(1);
}
console.log('Règles de dépendance respectées.');
