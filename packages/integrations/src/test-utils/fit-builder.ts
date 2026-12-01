import { fitCrc, FIT_EPOCH_S } from '../fit/decoder';

/**
 * Petit encodeur FIT pour les tests : produit des fichiers valides (en-tête 14 octets, CRC),
 * avec définitions, données, champs développeur et en-têtes à horodatage compressé.
 */
type Base = 'enum' | 'uint8' | 'uint16' | 'uint32' | 'uint32z' | 'string' | 'sint32';
const BASES: Record<Base, { code: number; size: number }> = {
  enum: { code: 0x00, size: 1 },
  uint8: { code: 0x02, size: 1 },
  uint16: { code: 0x84, size: 2 },
  sint32: { code: 0x85, size: 4 },
  uint32: { code: 0x86, size: 4 },
  uint32z: { code: 0x8c, size: 4 },
  string: { code: 0x07, size: 0 },
};

export interface FieldSpec {
  num: number;
  type: Base;
  /** Taille pour les chaînes. */
  size?: number;
}

export class FitBuilder {
  private body: number[] = [];

  define(
    local: number,
    global: number,
    fields: FieldSpec[],
    opts: { bigEndian?: boolean; devFieldSizes?: number[] } = {},
  ) {
    const dev = opts.devFieldSizes ?? [];
    this.body.push(0x40 | (dev.length ? 0x20 : 0) | local, 0, opts.bigEndian ? 1 : 0);
    const g = opts.bigEndian ? [global >> 8, global & 0xff] : [global & 0xff, global >> 8];
    this.body.push(...g, fields.length);
    for (const f of fields) this.body.push(f.num, f.size ?? BASES[f.type].size, BASES[f.type].code);
    if (dev.length) {
      this.body.push(dev.length);
      dev.forEach((size, i) => this.body.push(i, size, 0));
    }
    this.defs.set(local, { fields, bigEndian: !!opts.bigEndian, dev });
    return this;
  }
  private defs = new Map<number, { fields: FieldSpec[]; bigEndian: boolean; dev: number[] }>();

  data(
    local: number,
    values: (number | string | null)[],
    opts: { compressedOffset?: number } = {},
  ) {
    const def = this.defs.get(local);
    if (!def) throw new Error('définition absente');
    if (opts.compressedOffset !== undefined)
      this.body.push(0x80 | (local << 5) | (opts.compressedOffset & 0x1f));
    else this.body.push(local);
    def.fields.forEach((f, i) => {
      const v = values[i] ?? null;
      const size = f.size ?? BASES[f.type].size;
      if (f.type === 'string') {
        const bytes = Array.from(String(v ?? ''), (c) => c.charCodeAt(0)).slice(0, size - 1);
        this.body.push(...bytes, ...new Array(size - bytes.length).fill(0));
        return;
      }
      const invalid = {
        enum: 0xff,
        uint8: 0xff,
        uint16: 0xffff,
        uint32: 0xffffffff,
        uint32z: 0,
        sint32: 0x7fffffff,
      }[f.type];
      const n = v === null ? invalid : (v as number);
      const out: number[] = [];
      for (let k = 0; k < size; k++) out.push(Math.floor(n / 2 ** (8 * k)) & 0xff);
      this.body.push(...(def.bigEndian ? out.reverse() : out));
    });
    for (const size of def.dev) this.body.push(...new Array(size).fill(0x11));
    return this;
  }

  build(): Uint8Array {
    const header = [14, 0x20, 0x08, 0x08, 0, 0, 0, 0, 0x2e, 0x46, 0x49, 0x54, 0, 0];
    const size = this.body.length;
    header[4] = size & 0xff;
    header[5] = (size >> 8) & 0xff;
    header[6] = (size >> 16) & 0xff;
    header[7] = (size >> 24) & 0xff;
    const h = Uint8Array.from(header);
    const hc = fitCrc(h, 0, 12);
    h[12] = hc & 0xff;
    h[13] = hc >> 8;
    const all = new Uint8Array(14 + size + 2);
    all.set(h);
    all.set(this.body, 14);
    const crc = fitCrc(all, 0, 14 + size);
    all[14 + size] = crc & 0xff;
    all[15 + size] = crc >> 8;
    return all;
  }
}

/** Instant ISO → temps FIT. */
export const fitTime = (iso: string) => Date.parse(iso) / 1000 - FIT_EPOCH_S;

/** Fichier d'activité type : file_id, record compressé, session, activity. */
export function sampleActivityFit(opts: {
  start: string;
  sport: number;
  subSport?: number;
  timerS: number;
  distanceM?: number | null;
  avgHr?: number | null;
  maxHr?: number | null;
  cadence?: number | null;
  serial?: number | null;
  name?: string | null;
}): Uint8Array {
  const t0 = fitTime(opts.start);
  const b = new FitBuilder()
    .define(0, 0, [
      { num: 0, type: 'enum' },
      { num: 1, type: 'uint16' },
      { num: 2, type: 'uint16' },
      { num: 3, type: 'uint32z' },
      { num: 4, type: 'uint32' },
    ])
    .data(0, [4, 1, 4440, opts.serial === undefined ? 3999999999 : opts.serial, t0])
    // Message record (20) avec un champ développeur, puis un record compressé.
    .define(
      1,
      20,
      [
        { num: 253, type: 'uint32' },
        { num: 3, type: 'uint8' },
      ],
      { devFieldSizes: [2] },
    )
    .data(1, [t0 + 1, 120])
    .data(1, [null, 125], { compressedOffset: (t0 + 5) & 0x1f })
    .define(
      2,
      18,
      [
        { num: 253, type: 'uint32' },
        { num: 2, type: 'uint32' },
        { num: 5, type: 'enum' },
        { num: 6, type: 'enum' },
        { num: 7, type: 'uint32' },
        { num: 8, type: 'uint32' },
        { num: 9, type: 'uint32' },
        { num: 11, type: 'uint16' },
        { num: 16, type: 'uint8' },
        { num: 17, type: 'uint8' },
        { num: 18, type: 'uint8' },
        { num: 22, type: 'uint16' },
        { num: 110, type: 'string', size: 16 },
      ],
      { bigEndian: true },
    )
    .data(2, [
      t0 + opts.timerS,
      t0,
      opts.sport,
      opts.subSport ?? 0,
      (opts.timerS + 30) * 1000,
      opts.timerS * 1000,
      opts.distanceM == null ? null : opts.distanceM * 100,
      450,
      opts.avgHr ?? null,
      opts.maxHr ?? null,
      opts.cadence ?? null,
      42,
      opts.name ?? null,
    ])
    .define(3, 34, [
      { num: 253, type: 'uint32' },
      { num: 1, type: 'uint16' },
    ])
    .data(3, [t0 + opts.timerS, 1]);
  return b.build();
}
