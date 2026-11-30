import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BODY_AREAS } from './profile';
import { LOAD_SENSITIVITIES } from './recovery';

const dir = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const sql = readdirSync(dir)
  .filter((f) => f.endsWith('.sql'))
  .map((f) => readFileSync(join(dir, f), 'utf8'))
  .join('\n');
const quoted = (s: string) => [...s.matchAll(/'([^']+)'/g)].map((x) => x[1] as string);
function checkValues(column: string): string[] {
  const m = new RegExp(`check \\(${column} in \\(([^)]*)`, 'i').exec(sql);
  if (!m?.[1]) throw new Error(`check de ${column} introuvable`);
  return quoted(m[1]);
}

describe('listes contrôlées ↔ migration 0004', () => {
  it('sensibilité des alertes', () => {
    expect(checkValues('load_sensitivity')).toEqual([...LOAD_SENSITIVITIES]);
  });
  it('zones de douleur', () => {
    expect(checkValues('pain_area')).toEqual([...BODY_AREAS]);
  });
});
