import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildCiqualFoods,
  ciqualToSql,
  isValidGtin,
  lookupOffProduct,
  normalizeGtin,
  normalizeOffProduct,
  offNeedsReview,
  parseAlimXml,
  parseCiqualValue,
  parseCompoXml,
  parseGroupXml,
  offSearchQueries,
  searchOffCatalog,
  type FetchLike,
} from './index';

describe('CIQUAL : conversion des teneurs', () => {
  it('nombres à virgule, traces, sous la limite, inconnu', () => {
    expect(parseCiqualValue(' 12,5 ')).toEqual({ value: 12.5, belowLimit: false });
    expect(parseCiqualValue('traces')).toEqual({ value: 0, belowLimit: true });
    expect(parseCiqualValue('&lt; 0,5')).toEqual({ value: 0, belowLimit: true });
    expect(parseCiqualValue('-')).toEqual({ value: null, belowLimit: false });
    expect(parseCiqualValue('')).toEqual({ value: null, belowLimit: false });
  });
});

describe('CIQUAL : lecture des XML officiels', () => {
  const xml = (name: string) =>
    readFileSync(fileURLToPath(new URL(`./fixtures/ciqual/${name}.xml`, import.meta.url)), 'utf8');
  const foods = buildCiqualFoods(
    parseAlimXml(xml('alim')),
    parseCompoXml(xml('compo')),
    parseGroupXml(xml('alim_grp')),
  );
  it('un aliment par code, catégorie du sous-groupe', () => {
    expect(foods.map((f) => f.code)).toEqual(['9104', '36018']);
    expect(foods[0]?.name).toBe('Riz blanc, cuit, sans sel ajouté');
    expect(foods[0]?.category).toBe('pâtes, riz et céréales');
  });
  it('énergie UE, protéines N x 6,25, traces et « < x » à 0, confiance moyenne', () => {
    const rice = foods[0];
    expect(rice?.nutrients.energy_kcal).toBe(155);
    expect(rice?.nutrients.protein_g).toBe(3.31);
    expect(rice?.nutrients.carbs_g).toBe(33.2);
    expect(rice?.nutrients.sugars_g).toBe(0);
    expect(rice?.nutrients.fiber_g).toBe(1.4);
    expect(rice?.micros).toEqual({ calcium_mg: 6.3, iron_mg: 0, water_g: 61.4 });
    expect(rice?.confidence).toBe(0.81);
  });
  it('SQL déterministe et échappé', () => {
    const sql = ciqualToSql(foods, '2025-11-03');
    expect(sql).toBe(ciqualToSql(foods, '2025-11-03'));
    expect(sql).toContain("'Poulet, filet sans peau grillé/poêlé'");
    expect(sql).toContain(`'{"calcium_mg":6.3,"iron_mg":0,"water_g":61.4}'::jsonb`);
  });
});

describe('Open Food Facts', () => {
  it('codes-barres : clé de contrôle, UPC-A complété', () => {
    expect(isValidGtin('3017620422003')).toBe(true);
    expect(isValidGtin('3017620422004')).toBe(false);
    expect(isValidGtin('96385074')).toBe(true);
    expect(normalizeGtin('036000 291452')).toBe('0036000291452');
    expect(normalizeGtin('abc')).toBeNull();
  });

  const payload = {
    status: 1,
    product: {
      product_name_fr: 'Skyr nature',
      brands: 'Marque A, Marque B',
      product_quantity_unit: 'g',
      serving_size: '1 pot (150 g)',
      serving_quantity: '150',
      nutriments: {
        'energy-kcal_100g': 63,
        proteins_100g: 11,
        carbohydrates_100g: 4,
        sugars_100g: 4,
        fat_100g: 0.2,
        'saturated-fat_100g': 0.1,
        salt_100g: 0.1,
        calcium_100g: 0.15,
      },
      last_modified_t: 1700000000,
    },
  };

  it('normalisation : valeurs pour 100 g, inconnu = null, micros convertis', () => {
    const f = normalizeOffProduct(payload, '3017620422003');
    expect(f?.name).toBe('Skyr nature');
    expect(f?.brand).toBe('Marque A');
    expect(f?.nutrients.protein_g).toBe(11);
    expect(f?.nutrients.fiber_g).toBeNull();
    expect(f?.nutrients.micros.calcium_mg).toBe(150);
    expect(f?.serving).toEqual({ label: '1 pot (150 g)', quantity: 150 });
    expect(f?.missing).toEqual([]);
    expect(f && offNeedsReview(f)).toBe(false);
  });
  it('énergie en kJ seulement : convertie ; produit sans nom : ignoré', () => {
    const f = normalizeOffProduct({ product: { product_name: 'Jus', product_quantity_unit: 'ml', nutriments: { energy_100g: 184 } } }, '96385074');
    expect(f?.nutrients.energy_kcal).toBe(44);
    expect(f?.basis).toBe('ml');
    expect(f?.missing).toEqual(['protein_g', 'carbs_g', 'fat_g']);
    expect(f && offNeedsReview(f)).toBe(true);
    expect(normalizeOffProduct({ product: {} }, '96385074')).toBeNull();
  });
  it('recherche : code invalide, introuvable, trouvé, panne', async () => {
    const calls: string[] = [];
    const fetchOk: FetchLike = async (url, init) => {
      calls.push(`${url} ${JSON.stringify(init?.headers)}`);
      return { ok: true, status: 200, json: async () => payload };
    };
    expect(await lookupOffProduct('123', fetchOk)).toEqual({ status: 'invalid_code' });
    const found = await lookupOffProduct('3017620422003', fetchOk, { withUserAgent: true });
    expect(found.status).toBe('found');
    expect(calls[0]).toContain('/api/v2/product/3017620422003.json');
    expect(calls[0]).toContain('Tandem');
    const notFound: FetchLike = async () => ({ ok: true, status: 200, json: async () => ({ status: 0 }) });
    expect((await lookupOffProduct('3017620422003', notFound)).status).toBe('not_found');
    const down: FetchLike = async () => {
      throw new Error('réseau');
    };
    expect((await lookupOffProduct('3017620422003', down)).status).toBe('error');
  });

  it('recherche par mots-clés : Search-a-licious, puis ancienne recherche, sinon vide', async () => {
    const product = {
      code: '3033490004521',
      product_name_fr: 'Skyr nature',
      brands: 'Siggi\'s, Arla',
      nutriments: { 'energy-kcal_100g': 63, proteins_100g: 11, carbohydrates_100g: 4, fat_100g: 0.2 },
    };
    const urls: string[] = [];
    const modern: FetchLike = async (url) => {
      urls.push(url);
      return { ok: true, status: 200, json: async () => ({ hits: [product, product, { code: '12', product_name: 'X' }] }) };
    };
    const found = await searchOffCatalog('skyr', modern, { withUserAgent: false });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ barcode: '3033490004521', name: 'Skyr nature', brand: 'Siggi\'s' });
    expect(found[0]?.nutrients?.protein_g).toBe(11);
    expect(urls[0]).toContain('search.openfoodfacts.org/search?q=skyr');

    const legacyOnly: FetchLike = async (url) =>
      url.includes('search.openfoodfacts.org')
        ? { ok: false, status: 503, json: async () => ({}) }
        : { ok: true, status: 200, json: async () => ({ products: [{ ...product, nutriments: {} }] }) };
    const fallback = await searchOffCatalog('skyr', legacyOnly, { withUserAgent: false });
    expect(fallback[0]?.nutrients).toBeNull();

    const down: FetchLike = async () => {
      throw new Error('réseau');
    };
    expect(await searchOffCatalog('skyr', down)).toEqual([]);
    expect(await searchOffCatalog('sk', modern)).toEqual([]);
  });

  it('recherche : mots français avec leur équivalent anglais, puis requête souple', async () => {
    expect(offSearchQueries('Whey vanille Bulk')).toEqual({
      strict: 'whey (vanille OR vanilla) bulk',
      relaxed: 'whey OR (vanille OR vanilla) OR bulk',
    });
    expect(offSearchQueries('protéines')).toEqual({ strict: '(proteines OR protein)', relaxed: null });
    const queries: string[] = [];
    const strictEmpty: FetchLike = async (url) => {
      const q = new URL(url).searchParams.get('q') ?? '';
      queries.push(q);
      const hits = q.includes(' OR bulk')
        ? [{ code: '3033490004521', product_name: 'Pure Whey Protein Vanilla', brands: 'Bulk', nutriments: { 'energy-kcal_100g': 390, proteins_100g: 78, carbohydrates_100g: 6, fat_100g: 6 } }]
        : [];
      return { ok: true, status: 200, json: async () => ({ hits }) };
    };
    const found = await searchOffCatalog('whey vanille bulk', strictEmpty, { withUserAgent: false });
    expect(found[0]?.name).toBe('Pure Whey Protein Vanilla');
    expect(queries).toEqual(['whey (vanille OR vanilla) bulk', 'whey OR (vanille OR vanilla) OR bulk']);
  });
});
