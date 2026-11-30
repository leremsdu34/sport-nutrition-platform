import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CONSENT_TYPES, DATA_QUALITIES, SOURCE_TYPES, VALIDATION_STATUSES } from './traceability';

const dir = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const sql = readdirSync(dir)
  .filter((f) => f.endsWith('.sql'))
  .map((f) => readFileSync(join(dir, f), 'utf8'))
  .join('\n');

function enumValues(name: string): string[] {
  const m = new RegExp(`create type public\\.${name} as enum \\(([^)]*)\\)`, 'i').exec(sql);
  if (!m?.[1]) throw new Error(`type ${name} introuvable dans les migrations`);
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1] as string);
}

describe('énumérations TypeScript ↔ PostgreSQL', () => {
  it.each([
    ['source_type', SOURCE_TYPES],
    ['data_quality', DATA_QUALITIES],
    ['validation_status', VALIDATION_STATUSES],
    ['consent_type', CONSENT_TYPES],
  ] as const)('%s est identique', (name, values) => {
    expect(enumValues(name)).toEqual([...values]);
  });
});
