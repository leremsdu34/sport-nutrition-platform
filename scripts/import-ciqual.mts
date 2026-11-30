// Génère la migration de données CIQUAL à partir des fichiers XML officiels de l'Anses.
// Usage : node scripts/import-ciqual.mts <dossier des XML> <version AAAA-MM-JJ> > migration.sql
// Fichiers attendus : alim_<v>.xml, alim_grp_<v>.xml, compo_<v>.xml (Table Ciqual, Licence
// Ouverte / Etalab 2.0, https://doi.org/10.57745/RDMHWY). Sortie déterministe : mêmes fichiers,
// même migration.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildCiqualFoods,
  ciqualToSql,
  parseAlimXml,
  parseCompoXml,
  parseGroupXml,
} from '../packages/integrations/src/ciqual.ts';

const [dir, version] = process.argv.slice(2);
if (!dir || !version || !/^\d{4}-\d{2}-\d{2}$/.test(version)) {
  console.error('Usage : node scripts/import-ciqual.mts <dossier> <AAAA-MM-JJ>');
  process.exit(1);
}
const files = readdirSync(dir);
const pick = (prefix: string) => {
  const f = files.find((x) => x.startsWith(prefix) && x.endsWith('.xml'));
  if (!f) throw new Error(`fichier ${prefix}*.xml introuvable dans ${dir}`);
  return join(dir, f);
};
const read = (p: string) => readFileSync(p, 'utf8').replace(/^﻿/, '');
const paths = { alim: pick('alim_2'), grp: pick('alim_grp'), compo: pick('compo') };
const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');

const foods = buildCiqualFoods(
  parseAlimXml(read(paths.alim)),
  parseCompoXml(read(paths.compo)),
  parseGroupXml(read(paths.grp)),
);

process.stdout.write(`-- =============================================================================
-- Tandem — migration 0006 : référentiel CIQUAL ${version} (${foods.length} aliments)
-- Source : Anses, Table de composition nutritionnelle des aliments Ciqual 2025,
--   https://doi.org/10.57745/RDMHWY, Licence Ouverte / Etalab 2.0.
-- Généré par scripts/import-ciqual.mts (ne pas modifier à la main). Empreintes SHA-256 :
--   alim  ${sha(paths.alim)}
--   grp   ${sha(paths.grp)}
--   compo ${sha(paths.compo)}
-- Conversion : « - » = inconnu (null) ; « traces » et « < x » = 0 ; protéines N x 6,25 ;
-- énergie du règlement UE 1169/2011 ; glucides disponibles (fibres exclues).
-- =============================================================================

${ciqualToSql(foods, version)}
`);
