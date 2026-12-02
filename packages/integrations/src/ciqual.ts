/**
 * Import de la table CIQUAL (ANSES), Licence Ouverte / Etalab 2.0.
 * Lit les fichiers XML officiels (alim, alim_grp, compo) et produit des aliments normalisés,
 * valeurs pour 100 g. Fichier autonome (aucun import d'exécution) : il est aussi chargé tel quel
 * par scripts/import-ciqual.ts, qui génère la migration de données.
 *
 * Règles de conversion (documentées dans docs/product/phase-6-nutrition.md) :
 *  - « - » ou valeur absente : inconnu (null), jamais 0 ;
 *  - « traces » et « < x » (sous la limite de quantification) : 0, avec un repère `belowLimit` ;
 *  - décimales à virgule ;
 *  - protéines N x 6,25 et énergie du règlement UE 1169/2011, comme l'étiquetage des produits
 *    emballés (Open Food Facts), pour que les deux sources restent comparables ;
 *  - glucides : glucides disponibles (fibres exclues), convention européenne.
 */

export type CiqualNutrientKey =
  | 'energy_kcal'
  | 'protein_g'
  | 'carbs_g'
  | 'sugars_g'
  | 'fat_g'
  | 'sat_fat_g'
  | 'fiber_g'
  | 'salt_g'
  | 'alcohol_g';

export type CiqualMicroKey =
  | 'sodium_mg'
  | 'potassium_mg'
  | 'calcium_mg'
  | 'magnesium_mg'
  | 'phosphorus_mg'
  | 'iron_mg'
  | 'zinc_mg'
  | 'vitamin_c_mg'
  | 'vitamin_d_ug'
  | 'vitamin_b12_ug'
  | 'folate_ug'
  | 'water_g';

/** Code constituant CIQUAL → nutriment Tandem. */
export const CIQUAL_CORE: Record<string, CiqualNutrientKey> = {
  '328': 'energy_kcal',
  '25003': 'protein_g',
  '31000': 'carbs_g',
  '32000': 'sugars_g',
  '40000': 'fat_g',
  '40302': 'sat_fat_g',
  '34100': 'fiber_g',
  '10004': 'salt_g',
  '60000': 'alcohol_g',
};

export const CIQUAL_MICROS: Record<string, CiqualMicroKey> = {
  '10110': 'sodium_mg',
  '10190': 'potassium_mg',
  '10200': 'calcium_mg',
  '10120': 'magnesium_mg',
  '10150': 'phosphorus_mg',
  '10260': 'iron_mg',
  '10300': 'zinc_mg',
  '55100': 'vitamin_c_mg',
  '52100': 'vitamin_d_ug',
  '56600': 'vitamin_b12_ug',
  '56700': 'folate_ug',
  '400': 'water_g',
};

/** Indice de confiance CIQUAL (A = très fiable … D = moins fiable) → 0..1. */
export const CIQUAL_CONFIDENCE: Record<string, number> = { A: 1, B: 0.75, C: 0.5, D: 0.25 };

export interface CiqualValue {
  value: number | null;
  belowLimit: boolean;
}

/** Convertit une teneur CIQUAL (« 12,5 », « < 0,5 », « traces », « - »). */
export function parseCiqualValue(raw: string | null | undefined): CiqualValue {
  const s = decodeXml(raw ?? '').trim();
  if (s === '' || s === '-') return { value: null, belowLimit: false };
  if (/^traces$/i.test(s)) return { value: 0, belowLimit: true };
  if (s.startsWith('<')) {
    const limit = Number(s.slice(1).trim().replace(',', '.'));
    return Number.isFinite(limit)
      ? { value: 0, belowLimit: true }
      : { value: null, belowLimit: false };
  }
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) && n >= 0
    ? { value: n, belowLimit: false }
    : { value: null, belowLimit: false };
}

export interface CiqualAlim {
  code: string;
  name: string;
  groupCode: string;
  subGroupCode: string;
}

export interface CiqualCompo {
  alimCode: string;
  constCode: string;
  raw: string;
  confidence: string | null;
}

export interface CiqualGroup {
  code: string;
  name: string;
}

const tag = (block: string, name: string): string | null => {
  const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(block);
  return m ? decodeXml((m[1] ?? '').trim()) : null;
};

function* blocks(xml: string, name: string): Generator<string> {
  const re = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) yield m[1] ?? '';
}

export function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

export function parseAlimXml(xml: string): CiqualAlim[] {
  const out: CiqualAlim[] = [];
  for (const b of blocks(xml, 'ALIM')) {
    const code = tag(b, 'alim_code');
    const name = tag(b, 'alim_nom_fr');
    if (!code || !name) continue;
    out.push({
      code,
      name: name.replace(/\s+/g, ' '),
      groupCode: tag(b, 'alim_grp_code') ?? '',
      subGroupCode: tag(b, 'alim_ssgrp_code') ?? '',
    });
  }
  return out;
}

/** Sous-groupes (niveau 2) : le libellé le plus utile comme catégorie d'aliment. */
export function parseGroupXml(xml: string): CiqualGroup[] {
  const seen = new Map<string, string>();
  for (const b of blocks(xml, 'ALIM_GRP')) {
    const code = tag(b, 'alim_ssgrp_code');
    const name = tag(b, 'alim_ssgrp_nom_fr');
    if (code && name && name !== '-' && !seen.has(code)) seen.set(code, name.replace(/\s+/g, ' '));
  }
  return [...seen].map(([code, name]) => ({ code, name }));
}

export function parseCompoXml(xml: string): CiqualCompo[] {
  const wanted = new Set([...Object.keys(CIQUAL_CORE), ...Object.keys(CIQUAL_MICROS)]);
  const out: CiqualCompo[] = [];
  for (const b of blocks(xml, 'COMPO')) {
    const constCode = tag(b, 'const_code');
    if (!constCode || !wanted.has(constCode)) continue;
    const alimCode = tag(b, 'alim_code');
    if (!alimCode) continue;
    out.push({
      alimCode,
      constCode,
      raw: tag(b, 'teneur') ?? '',
      confidence: tag(b, 'code_confiance'),
    });
  }
  return out;
}

export interface CiqualFood {
  code: string;
  name: string;
  category: string | null;
  nutrients: Record<CiqualNutrientKey, number | null>;
  micros: Partial<Record<CiqualMicroKey, number>>;
  /** Moyenne des indices de confiance de l'énergie et des macronutriments (0..1), null si aucun. */
  confidence: number | null;
}

const CONFIDENCE_KEYS: readonly CiqualNutrientKey[] = [
  'energy_kcal',
  'protein_g',
  'carbs_g',
  'fat_g',
];

export function buildCiqualFoods(
  alims: readonly CiqualAlim[],
  compos: readonly CiqualCompo[],
  groups: readonly CiqualGroup[],
): CiqualFood[] {
  const groupName = new Map(groups.map((g) => [g.code, g.name]));
  const byAlim = new Map<string, CiqualCompo[]>();
  for (const c of compos) {
    const list = byAlim.get(c.alimCode);
    if (list) list.push(c);
    else byAlim.set(c.alimCode, [c]);
  }
  return alims
    .map((a): CiqualFood => {
      const nutrients: Record<CiqualNutrientKey, number | null> = {
        energy_kcal: null,
        protein_g: null,
        carbs_g: null,
        sugars_g: null,
        fat_g: null,
        sat_fat_g: null,
        fiber_g: null,
        salt_g: null,
        alcohol_g: null,
      };
      const micros: Partial<Record<CiqualMicroKey, number>> = {};
      const conf: number[] = [];
      for (const c of byAlim.get(a.code) ?? []) {
        const v = parseCiqualValue(c.raw).value;
        const core = CIQUAL_CORE[c.constCode];
        if (core) {
          nutrients[core] = v;
          const score = c.confidence ? CIQUAL_CONFIDENCE[c.confidence] : undefined;
          if (v !== null && score !== undefined && CONFIDENCE_KEYS.includes(core)) conf.push(score);
        }
        const micro = CIQUAL_MICROS[c.constCode];
        if (micro && v !== null) micros[micro] = v;
      }
      return {
        code: a.code,
        name: a.name,
        category: groupName.get(a.subGroupCode) ?? null,
        nutrients,
        micros,
        confidence: conf.length
          ? Math.round((conf.reduce((s, x) => s + x, 0) / conf.length) * 100) / 100
          : null,
      };
    })
    .sort((x, y) => Number(x.code) - Number(y.code));
}

const sqlText = (s: string | null) => (s === null ? 'null' : `'${s.replace(/'/g, "''")}'`);
const sqlNum = (n: number | null) => (n === null ? 'null' : String(n));

/** Instructions SQL d'insertion (référentiel public : owner_user_id null). */
export function ciqualToSql(foods: readonly CiqualFood[], version: string, batch = 250): string {
  const cols =
    'source_code, source_version, external_id, name, category, basis, energy_kcal, protein_g, ' +
    'carbs_g, sugars_g, fat_g, sat_fat_g, fiber_g, salt_g, alcohol_g, micros, data_quality, confidence';
  const lines: string[] = [];
  for (let i = 0; i < foods.length; i += batch) {
    const rows = foods.slice(i, i + batch).map((f) => {
      const n = f.nutrients;
      const micros = JSON.stringify(
        Object.fromEntries(Object.entries(f.micros).sort(([a], [b]) => a.localeCompare(b))),
      );
      return `  ('ciqual', ${sqlText(version)}, ${sqlText(f.code)}, ${sqlText(f.name)}, ${sqlText(f.category)}, 'g', ${[
        n.energy_kcal,
        n.protein_g,
        n.carbs_g,
        n.sugars_g,
        n.fat_g,
        n.sat_fat_g,
        n.fiber_g,
        n.salt_g,
        n.alcohol_g,
      ]
        .map(sqlNum)
        .join(', ')}, ${sqlText(micros)}::jsonb, 'measured', ${sqlNum(f.confidence)})`;
    });
    lines.push(`insert into public.food_items (${cols}) values\n${rows.join(',\n')};`);
  }
  return lines.join('\n\n');
}
