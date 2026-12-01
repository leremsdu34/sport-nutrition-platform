// Assemble le code serveur des coachs (@tandem/ai-engine et ses dépendances du monorepo) en un
// fichier JavaScript importable par les Edge Functions (Deno). Les paquets npm externes sont
// chargés par Deno (« npm: ») : même version majeure que le monorepo pour supabase-js et zod
// (comme _shared/supabase.ts), version exacte pour le SDK Anthropic.
//   node scripts/build-edge.mjs          → écrit le bundle
//   node scripts/build-edge.mjs --check  → échoue si le bundle committé n'est pas à jour (CI)
import { build } from 'esbuild';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const pkg = (name, from = '') =>
  JSON.parse(readFileSync(join(root, from, 'node_modules', name, 'package.json'), 'utf8')).version;
const major = (v) => v.split('.')[0];
const npm = {
  '@supabase/supabase-js': `npm:@supabase/supabase-js@${major(pkg('@supabase/supabase-js'))}`,
  '@anthropic-ai/sdk': `npm:@anthropic-ai/sdk@${pkg('@anthropic-ai/sdk')}`,
  zod: `npm:zod@${major(pkg('zod'))}`,
};
const out = join(root, 'supabase/functions/_shared/coach.bundle.js');

const result = await build({
  entryPoints: [join(root, 'packages/ai-engine/src/edge.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  mainFields: ['module', 'main'],
  conditions: ['import', 'default'],
  write: false,
  legalComments: 'none',
  logLevel: 'warning',
  plugins: [
    {
      name: 'deno-npm',
      setup(b) {
        b.onResolve({ filter: /^(@supabase\/supabase-js|@anthropic-ai\/sdk|zod)$/ }, (args) => ({
          path: npm[args.path],
          external: true,
        }));
      },
    },
  ],
});
const banner =
  '// Fichier généré par scripts/build-edge.mjs : ne pas modifier à la main.\n// deno-lint-ignore-file\n// @ts-nocheck\n';
const code = banner + result.outputFiles[0].text;

if (process.argv.includes('--check')) {
  if (!existsSync(out) || readFileSync(out, 'utf8') !== code) {
    console.error(
      'Bundle des Edge Functions périmé : lance « pnpm build:edge » et committe le résultat.',
    );
    process.exit(1);
  }
  console.log('Bundle des Edge Functions à jour.');
} else {
  writeFileSync(out, code);
  console.log(`Bundle écrit : ${out} (${Math.round(code.length / 1024)} Ko)`);
}
