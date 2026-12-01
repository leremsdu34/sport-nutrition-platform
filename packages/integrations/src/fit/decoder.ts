/**
 * Décodeur FIT (Flexible and Interoperable Data Transfer, Garmin) écrit pour Tandem, sans
 * dépendance : en-tête, messages de définition et de données, en-têtes à horodatage compressé,
 * champs développeur (ignorés), fichiers chaînés, contrôle CRC-16.
 *
 * Seuls les messages utiles à Tandem sont conservés (file_id, session, activity, weight_scale),
 * les autres sont parcourus puis ignorés. Les valeurs « invalides » du protocole (0xFF…, 0 pour
 * les types z) deviennent null : jamais de valeur inventée.
 *
 * Référence : FIT Protocol, Garmin FIT SDK (structure publique du format).
 */

export const FIT_EPOCH_S = 631065600; // 1989-12-31T00:00:00Z en secondes Unix

/** Messages globaux conservés (numéros du profil FIT). */
export const FIT_MESG = {
  fileId: 0,
  session: 18,
  weightScale: 30,
  activity: 34,
} as const;

const KEPT = new Set<number>(Object.values(FIT_MESG));

export type FitValue = number | string | null;
export interface FitMessage {
  /** Numéro de message global. */
  num: number;
  /** Valeurs brutes par numéro de champ (échelles non appliquées), null si invalides. */
  fields: Map<number, FitValue>;
}

export class FitDecodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FitDecodeError';
  }
}

interface FieldDef {
  num: number;
  size: number;
  baseType: number;
}
interface Definition {
  global: number;
  littleEndian: boolean;
  fields: FieldDef[];
  devSize: number;
}

const CRC_TABLE = [
  0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401,
  0x5000, 0x9c01, 0x8801, 0x4400,
];

/** CRC-16 du protocole FIT. */
export function fitCrc(bytes: Uint8Array, start = 0, end = bytes.length, seed = 0): number {
  let crc = seed;
  for (let i = start; i < end; i++) {
    const b = bytes[i] as number;
    let tmp = CRC_TABLE[crc & 0xf] as number;
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ (CRC_TABLE[b & 0xf] as number);
    tmp = CRC_TABLE[crc & 0xf] as number;
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ (CRC_TABLE[(b >> 4) & 0xf] as number);
  }
  return crc;
}

/** Taille d'un élément et valeur invalide de chaque type de base (5 bits de poids faible). */
const BASE_TYPES: Record<number, { size: number; invalid: number | bigint | null }> = {
  0x00: { size: 1, invalid: 0xff }, // enum
  0x01: { size: 1, invalid: 0x7f }, // sint8
  0x02: { size: 1, invalid: 0xff }, // uint8
  0x03: { size: 2, invalid: 0x7fff }, // sint16
  0x04: { size: 2, invalid: 0xffff }, // uint16
  0x05: { size: 4, invalid: 0x7fffffff }, // sint32
  0x06: { size: 4, invalid: 0xffffffff }, // uint32
  0x07: { size: 1, invalid: null }, // string
  0x08: { size: 4, invalid: null }, // float32 (invalide : NaN)
  0x09: { size: 8, invalid: null }, // float64
  0x0a: { size: 1, invalid: 0x00 }, // uint8z
  0x0b: { size: 2, invalid: 0x0000 }, // uint16z
  0x0c: { size: 4, invalid: 0x00000000 }, // uint32z
  0x0d: { size: 1, invalid: 0xff }, // byte
  0x0e: { size: 8, invalid: 0x7fffffffffffffffn }, // sint64
  0x0f: { size: 8, invalid: 0xffffffffffffffffn }, // uint64
  0x10: { size: 8, invalid: 0n }, // uint64z
};

/** Décodage UTF-8 sans TextDecoder (absent de certains moteurs JS mobiles). */
export function decodeUtf8(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length;) {
    const b = bytes[i] as number;
    let cp: number;
    let n: number;
    if (b < 0x80) [cp, n] = [b, 1];
    else if (b >> 5 === 0x6) [cp, n] = [b & 0x1f, 2];
    else if (b >> 4 === 0xe) [cp, n] = [b & 0x0f, 3];
    else if (b >> 3 === 0x1e) [cp, n] = [b & 0x07, 4];
    else [cp, n] = [0xfffd, 1];
    for (let k = 1; k < n; k++) cp = (cp << 6) | ((bytes[i + k] ?? 0) & 0x3f);
    out += String.fromCodePoint(cp > 0x10ffff ? 0xfffd : cp);
    i += n;
  }
  return out;
}

function readField(
  view: DataView,
  bytes: Uint8Array,
  offset: number,
  f: FieldDef,
  le: boolean,
): FitValue {
  const type = f.baseType & 0x1f;
  const bt = BASE_TYPES[type];
  if (!bt) return null; // type inconnu : ignoré
  if (type === 0x07) {
    const raw = bytes.subarray(offset, offset + f.size);
    const end = raw.indexOf(0);
    const s = decodeUtf8(end === -1 ? raw : raw.subarray(0, end)).trim();
    return s.length ? s : null;
  }
  // Tableaux : seul le premier élément est utile aux messages conservés.
  if (f.size < bt.size) return null;
  let v: number | bigint;
  switch (type) {
    case 0x00:
    case 0x02:
    case 0x0a:
    case 0x0d:
      v = view.getUint8(offset);
      break;
    case 0x01:
      v = view.getInt8(offset);
      break;
    case 0x03:
      v = view.getInt16(offset, le);
      break;
    case 0x04:
    case 0x0b:
      v = view.getUint16(offset, le);
      break;
    case 0x05:
      v = view.getInt32(offset, le);
      break;
    case 0x06:
    case 0x0c:
      v = view.getUint32(offset, le);
      break;
    case 0x08:
      v = view.getFloat32(offset, le);
      return Number.isFinite(v) ? v : null;
    case 0x09:
      v = view.getFloat64(offset, le);
      return Number.isFinite(v) ? v : null;
    case 0x0e:
      v = view.getBigInt64(offset, le);
      break;
    default:
      v = view.getBigUint64(offset, le);
  }
  if (v === bt.invalid) return null;
  return typeof v === 'bigint' ? Number(v) : v;
}

interface ReaderState {
  p: number;
  dataEnd: number;
  lastTimestamp: number | null;
  keep: ReadonlySet<number>;
}

function readDefinition(
  view: DataView,
  bytes: Uint8Array,
  header: number,
  st: ReaderState,
): Definition {
  let p = st.p;
  if (p + 5 > st.dataEnd) throw new FitDecodeError('Définition FIT tronquée.');
  const littleEndian = bytes[p + 1] === 0;
  const global = view.getUint16(p + 2, littleEndian);
  const count = bytes[p + 4] as number;
  p += 5;
  const fields: FieldDef[] = [];
  for (let i = 0; i < count; i++) {
    fields.push({
      num: bytes[p] as number,
      size: bytes[p + 1] as number,
      baseType: bytes[p + 2] as number,
    });
    p += 3;
  }
  let devSize = 0;
  if (header & 0x20) {
    const devCount = bytes[p++] as number;
    for (let i = 0; i < devCount; i++) {
      devSize += bytes[p + 1] as number;
      p += 3;
    }
  }
  if (p > st.dataEnd) throw new FitDecodeError('Définition FIT tronquée.');
  st.p = p;
  return { global, littleEndian, fields, devSize };
}

/** Lit un message de données ; renvoie le message s'il est conservé (sinon null). */
function readData(
  view: DataView,
  bytes: Uint8Array,
  def: Definition,
  st: ReaderState,
  out: FitMessage[],
): FitMessage | null {
  const size = def.fields.reduce((s, f) => s + f.size, 0) + def.devSize;
  if (st.p + size > st.dataEnd) throw new FitDecodeError('Message FIT tronqué.');
  const keep = st.keep.has(def.global);
  const msg: FitMessage | null = keep ? { num: def.global, fields: new Map() } : null;
  let off = st.p;
  for (const f of def.fields) {
    // L'horodatage est toujours lu : il sert de référence aux en-têtes compressés.
    if (msg || f.num === 253) {
      const v = readField(view, bytes, off, f, def.littleEndian);
      if (msg) msg.fields.set(f.num, v);
      if (f.num === 253 && typeof v === 'number') st.lastTimestamp = v;
    }
    off += f.size;
  }
  st.p += size;
  if (msg) out.push(msg);
  return msg;
}

export interface FitDecodeResult {
  messages: FitMessage[];
  /** Nombre de fichiers FIT chaînés lus. */
  files: number;
}

/**
 * Décode un fichier FIT complet. Lève FitDecodeError si le fichier n'est pas un FIT valide
 * (signature, taille, CRC) : un fichier corrompu n'est jamais importé à moitié.
 */
export function decodeFit(
  input: Uint8Array,
  opts: { messages?: ReadonlySet<number> } = {},
): FitDecodeResult {
  const keep = opts.messages ?? KEPT;
  const bytes = input;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const messages: FitMessage[] = [];
  let pos = 0;
  let files = 0;

  while (pos < bytes.length) {
    if (bytes.length - pos < 12) {
      if (files > 0) break; // octets de bourrage après le dernier fichier
      throw new FitDecodeError('Fichier trop court pour être un fichier FIT.');
    }
    const headerSize = bytes[pos] as number;
    if (headerSize !== 12 && headerSize !== 14) {
      throw new FitDecodeError('En-tête FIT invalide.');
    }
    const dataSize = view.getUint32(pos + 4, true);
    const sig = String.fromCharCode(...bytes.subarray(pos + 8, pos + 12));
    if (sig !== '.FIT') throw new FitDecodeError('Ce fichier n’est pas un fichier FIT.');
    const dataStart = pos + headerSize;
    const dataEnd = dataStart + dataSize;
    if (dataEnd + 2 > bytes.length) throw new FitDecodeError('Fichier FIT tronqué.');
    if (headerSize === 14) {
      const headerCrc = view.getUint16(pos + 12, true);
      if (headerCrc !== 0 && headerCrc !== fitCrc(bytes, pos, pos + 12)) {
        throw new FitDecodeError('En-tête FIT corrompu (CRC).');
      }
    }
    const fileCrc = view.getUint16(dataEnd, true);
    if (fitCrc(bytes, pos, dataEnd) !== fileCrc) {
      throw new FitDecodeError('Fichier FIT corrompu (CRC).');
    }

    const state: ReaderState = { p: dataStart, dataEnd, lastTimestamp: null, keep };
    const defs = new Map<number, Definition>();
    while (state.p < dataEnd) {
      const header = bytes[state.p++] as number;
      if (header & 0x80) {
        // En-tête à horodatage compressé : message de données, type local sur 2 bits.
        const def = defs.get((header >> 5) & 0x03);
        if (!def) throw new FitDecodeError('Message FIT sans définition.');
        const prev = state.lastTimestamp;
        const offset = header & 0x1f;
        const ts = prev === null ? null : prev + ((offset - (prev & 0x1f)) & 0x1f);
        const msg = readData(view, bytes, def, state, messages);
        if (ts !== null && msg && !msg.fields.has(253)) msg.fields.set(253, ts);
        if (ts !== null && state.lastTimestamp === prev) state.lastTimestamp = ts;
      } else if (header & 0x40) {
        defs.set(header & 0x0f, readDefinition(view, bytes, header, state));
      } else {
        const def = defs.get(header & 0x0f);
        if (!def) throw new FitDecodeError('Message FIT sans définition.');
        readData(view, bytes, def, state, messages);
      }
    }
    if (state.p !== dataEnd) throw new FitDecodeError('Structure FIT incohérente.');
    files++;
    pos = dataEnd + 2;
  }
  if (files === 0) throw new FitDecodeError('Fichier FIT vide.');
  return { messages, files };
}

/** Instant FIT (secondes depuis 1989-12-31 UTC) → ISO 8601 UTC. */
export function fitTimeToIso(t: number): string {
  return new Date((t + FIT_EPOCH_S) * 1000).toISOString();
}
