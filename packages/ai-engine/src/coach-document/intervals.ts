/**
 * Tableau des intervalles d'une séance (export Garmin Connect et équivalents) : lecture et
 * calculs faits par l'application, pas par le modèle (demande de Remi du 09/12/2026). Le coach
 * reçoit, sous le texte du document, un résumé chiffré exact : chaque bloc de course (durée,
 * allure, FC, cadence, foulée, rapport vertical), FC des récupérations, course continue la plus
 * longue, dérive cardiaque, meilleures valeurs de foulée. Il n'a plus qu'à interpréter.
 */
export const INTERVAL_ANALYSIS_ALGORITHM = {
  id: 'training.interval_table',
  version: '1.0.0',
} as const;

type Kind = 'warmup' | 'run' | 'recovery' | 'cooldown' | 'other';

export interface IntervalRow {
  line: number;
  label: string | null;
  step: string;
  kind: Kind;
  duration_s: number | null;
  distance_km: number | null;
  pace_s: number | null;
  hr_avg: number | null;
  hr_max: number | null;
  cadence: number | null;
  ground_contact_ms: number | null;
  stride_m: number | null;
  vertical_osc_cm: number | null;
  vertical_ratio: number | null;
  power_w: number | null;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

/** Colonnes reconnues : la première expression qui correspond à l'en-tête normalisé. */
const COLUMNS: readonly [keyof IntervalRow | 'summary_skip', RegExp][] = [
  ['label', /^(intervalle|interval|lap|tour)s?$/],
  ['step', /^type d.?etape|^step type/],
  ['duration_s', /^(duree|time|temps)$/],
  ['distance_km', /^distance/],
  ['pace_s', /^allure moyenne$|^avg pace$|^allure$/],
  ['hr_avg', /^frequence cardiaque moyenne|^fc moy|^avg hr/],
  ['hr_max', /^frequence cardiaque max|^fc max|^max hr/],
  ['cadence', /^cadence de course moyenne|^cadence moyenne|^avg run cadence/],
  ['ground_contact_ms', /temps de contact/],
  ['stride_m', /longueur moyenne des foulees|^avg stride/],
  ['vertical_osc_cm', /oscillation verticale/],
  ['vertical_ratio', /rapport vertical/],
  ['power_w', /^puissance moyenne|^avg power/],
];

function kindOf(step: string): Kind {
  const s = norm(step);
  if (/chau|warm/.test(s)) return 'warmup';
  if (/recup|repos|marche|recover|rest|walk/.test(s)) return 'recovery';
  if (/calme|cool/.test(s)) return 'cooldown';
  if (/course|run|footing|actif|active|interval/.test(s)) return 'run';
  return 'other';
}

/** « 7:43.0 », « 1:00:43 », « 0:43.4 » → secondes. */
export function parseClock(v: string): number | null {
  const t = v.trim();
  if (!/^\d{1,2}(:\d{1,2}){1,2}([.,]\d+)?$/.test(t)) return null;
  const parts = t.replace(',', '.').split(':').map(Number);
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

const num = (v: string | undefined): number | null => {
  if (v == null) return null;
  const t = v.trim().replace(/\s/g, '').replace(',', '.');
  if (!t || t === '--' || !/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
};

/** Découpe une ligne CSV (séparateur donné, guillemets doubles respectés). */
function splitRow(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === sep && !quoted) {
      out.push(cur.trim());
      cur = '';
    } else cur += c;
  }
  out.push(cur.trim());
  return out;
}

function mapColumns(headers: readonly string[]): Map<number, keyof IntervalRow> {
  const map = new Map<number, keyof IntervalRow>();
  const used = new Set<string>();
  headers.forEach((h, i) => {
    const n = norm(h);
    for (const [key, re] of COLUMNS) {
      if (key === 'summary_skip' || used.has(key)) continue;
      if (re.test(n)) {
        map.set(i, key);
        used.add(key);
        break;
      }
    }
  });
  return map;
}

function toRow(cells: Record<string, string>, line: number): IntervalRow | null {
  const step = cells.step ?? '';
  const label = (cells.label ?? '').trim() || null;
  if (/recapitulatif|summary|total/.test(norm(`${label ?? ''} ${step}`))) return null;
  const duration = parseClock(cells.duration_s ?? '');
  if (!step && duration == null) return null;
  return {
    line,
    label,
    step: step.trim(),
    kind: kindOf(step),
    duration_s: duration,
    distance_km: num(cells.distance_km),
    pace_s: parseClock(cells.pace_s ?? ''),
    hr_avg: num(cells.hr_avg),
    hr_max: num(cells.hr_max),
    cadence: num(cells.cadence),
    ground_contact_ms: num(cells.ground_contact_ms),
    stride_m: num(cells.stride_m),
    vertical_osc_cm: num(cells.vertical_osc_cm),
    vertical_ratio: num(cells.vertical_ratio),
    power_w: num(cells.power_w),
  };
}

/**
 * Lignes du tableau des intervalles d'un texte : tableau CSV (« ; », tabulation, « | » ou « , »)
 * dont l'en-tête contient le type d'étape et la durée, ou lignes « colonne : valeur ; … ».
 * Null si le texte n'en contient pas (au moins 3 lignes).
 */
export function parseIntervalTable(text: string): IntervalRow[] | null {
  const lines = text.split(/\r?\n/);
  // 1. Tableau avec en-tête.
  for (let h = 0; h < lines.length; h++) {
    const raw = lines[h] ?? '';
    if (!/type d.?[ée]tape|step type/i.test(raw)) continue;
    const sep = [';', '\t', '|', ','].find((s) => raw.split(s).length >= 5);
    if (!sep) continue;
    const cols = mapColumns(splitRow(raw, sep));
    if (![...cols.values()].includes('step') || ![...cols.values()].includes('duration_s'))
      continue;
    const rows: IntervalRow[] = [];
    for (let i = h + 1; i < lines.length; i++) {
      const l = lines[i] ?? '';
      if (!l.trim()) {
        if (rows.length) break;
        continue;
      }
      const cells = splitRow(l.replace(/^\|/, '').replace(/\|$/, ''), sep);
      if (cells.length < 4) break;
      const named: Record<string, string> = {};
      cols.forEach((key, idx) => {
        named[key] = cells[idx] ?? '';
      });
      const row = toRow(named, rows.length + 1);
      if (row) rows.push(row);
    }
    if (rows.length >= 3) return rows;
  }
  // 2. Une ligne par intervalle : « Type d'étape : Course à pied ; Durée : 2:00 ; … ».
  const rows: IntervalRow[] = [];
  for (const l of lines) {
    if (!/type d.?[ée]tape\s*:/i.test(l)) continue;
    const pairs = l.split(/\s*;\s*/).map((p): [string, string] => {
      const k = p.indexOf(':');
      return k < 0 ? ['', ''] : [p.slice(0, k), p.slice(k + 1)];
    });
    const cols = mapColumns(pairs.map(([k]) => k));
    const named: Record<string, string> = {};
    cols.forEach((key, idx) => {
      named[key] = (pairs[idx]?.[1] ?? '').trim();
    });
    const row = toRow(named, rows.length + 1);
    if (row) rows.push(row);
  }
  return rows.length >= 3 ? rows : null;
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const clock = (s: number) => {
  const t = Math.round(s);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};
const kmh = (paceS: number) => r1(3600 / paceS);
const fr = (v: number) => String(v).replace('.', ',');

/** Moyenne pondérée par la durée (ou simple si une durée manque). */
function weighted(rows: readonly IntervalRow[], pick: (r: IntervalRow) => number | null) {
  const pts = rows.flatMap((r) => {
    const v = pick(r);
    return v == null ? [] : [{ v, w: r.duration_s ?? 1 }];
  });
  if (!pts.length) return null;
  const w = pts.reduce((t, p) => t + p.w, 0);
  return Math.round(pts.reduce((t, p) => t + p.v * p.w, 0) / w);
}

const mean = (xs: readonly (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
};

/** Résumé chiffré du tableau, en français, à joindre au texte du document. */
export function intervalSummary(rows: readonly IntervalRow[]): string | null {
  const runs = rows.filter((r) => r.kind === 'run');
  if (runs.length < 2) return null;

  // Segments de course enchaînés sans récupération.
  const segments: IntervalRow[][] = [];
  let cur: IntervalRow[] = [];
  for (const r of rows) {
    if (r.kind === 'run') cur.push(r);
    else if (cur.length) {
      segments.push(cur);
      cur = [];
    }
  }
  if (cur.length) segments.push(cur);
  // Blocs répétés : course isolée entre deux récupérations ; la course continue, le reste.
  const blocks = segments.filter((s) => s.length === 1).flat();
  const continuous = segments
    .filter((s) => s.length > 1)
    .map((s) => ({
      rows: s,
      duration: s.reduce((t, r) => t + (r.duration_s ?? 0), 0),
      distance: s.reduce((t, r) => t + (r.distance_km ?? 0), 0),
    }))
    .sort((a, b) => b.duration - a.duration);

  const name = (r: IntervalRow) =>
    blocks.includes(r) ? `bloc ${blocks.indexOf(r) + 1}` : `ligne ${r.line}`;
  const metric = (r: IntervalRow) =>
    [
      r.duration_s != null ? clock(r.duration_s) : null,
      r.distance_km != null ? `${fr(r.distance_km)} km` : null,
      r.pace_s != null ? `${clock(r.pace_s)}/km (${fr(kmh(r.pace_s))} km/h)` : null,
      r.hr_avg != null ? `FC ${r.hr_avg}${r.hr_max != null ? ` (max ${r.hr_max})` : ''}` : null,
      r.cadence != null ? `cadence ${r.cadence}` : null,
      r.stride_m != null ? `foulée ${fr(r.stride_m)} m` : null,
      r.vertical_ratio != null ? `rapport vertical ${fr(r.vertical_ratio)} %` : null,
      r.ground_contact_ms != null ? `contact ${r.ground_contact_ms} ms` : null,
    ]
      .filter(Boolean)
      .join(', ');

  const out: string[] = [
    'Calculs de l’application sur le tableau des intervalles (valeurs exactes, à citer telles quelles) :',
  ];
  const warm = rows.find((r) => r.kind === 'warmup');
  if (warm) out.push(`- Échauffement : ${metric(warm)}.`);
  if (blocks.length) {
    out.push(`- Blocs de course répétés (${blocks.length}) :`);
    blocks.forEach((r, i) => out.push(`  ${i + 1}. ${metric(r)}`));
    const hrs = blocks.map((r) => r.hr_avg);
    if (hrs.every((h) => h != null))
      out.push(`- FC moyenne des blocs, dans l’ordre : ${hrs.join(' / ')}.`);
    if (blocks.length >= 4) {
      const half = Math.floor(blocks.length / 2);
      const a = blocks.slice(0, half);
      const b = blocks.slice(blocks.length - half);
      const ha = mean(a.map((r) => r.hr_avg));
      const hb = mean(b.map((r) => r.hr_avg));
      const pa = mean(a.map((r) => r.pace_s));
      const pb = mean(b.map((r) => r.pace_s));
      if (ha != null && hb != null)
        out.push(
          `- Dérive sur les blocs : FC moyenne ${ha} sur la première moitié, ${hb} sur la seconde (${hb - ha >= 0 ? '+' : ''}${hb - ha})${pa != null && pb != null ? ` ; allure ${clock(pa)}/km puis ${clock(pb)}/km` : ''}.`,
        );
    }
  }
  const recs = rows.filter((r) => r.kind === 'recovery' && r.hr_avg != null);
  if (recs.length) {
    out.push(
      `- FC moyenne des récupérations, dans l’ordre : ${recs.map((r) => r.hr_avg).join(' / ')}.`,
    );
    // Les 3 derniers blocs : la marche fait-elle encore redescendre le cœur ?
    const lastBlocks = blocks.slice(-3);
    const lastRecs = lastBlocks.flatMap((b) => {
      const next = rows.find((r) => r.line > b.line);
      return next && next.kind === 'recovery' && next.hr_avg != null ? [next] : [];
    });
    const runHr = mean(lastBlocks.map((r) => r.hr_avg));
    const recHr = mean(lastRecs.map((r) => r.hr_avg));
    if (lastBlocks.length >= 2 && runHr != null && recHr != null)
      out.push(
        `- ${lastBlocks.length} derniers blocs : FC moyenne ${runHr} en course, ${recHr} en récupération (écart ${runHr - recHr}).`,
      );
  }
  const c = continuous[0];
  if (c) {
    const first = c.rows[0] as IntervalRow;
    const last = c.rows[c.rows.length - 1] as IntervalRow;
    const parts = c.rows.map((r) => (r.duration_s != null ? clock(r.duration_s) : '?')).join(' + ');
    const dists = c.rows.map((r) => fr(r.distance_km ?? 0)).join(' + ');
    const hr = weighted(c.rows, (r) => r.hr_avg);
    const max = Math.max(...c.rows.map((r) => r.hr_max ?? 0));
    out.push(
      `- Course continue la plus longue (lignes ${first.line} à ${last.line}) : ${clock(c.duration)} (${parts}), ${fr(Math.round(c.distance * 100) / 100)} km (${dists})${hr != null ? `, FC moyenne ${hr}` : ''}${max ? `, max ${max}` : ''} ; FC par partie : ${c.rows.map((r) => r.hr_avg ?? '?').join(' / ')}.`,
    );
    c.rows.forEach((r) => out.push(`  · ${metric(r)}`));
  }
  const best = (
    label: string,
    pick: (r: IntervalRow) => number | null,
    dir: 1 | -1,
    unit: string,
  ) => {
    const vals = runs.flatMap((r) => (pick(r) == null ? [] : [{ r, v: pick(r) as number }]));
    if (vals.length < 2) return;
    const top = vals.reduce((a, b) => (b.v * dir > a.v * dir ? b : a));
    const at = vals.filter((x) => x.v === top.v).map((x) => name(x.r));
    out.push(`- ${label} : ${fr(top.v)}${unit} (${at.join(', ')}).`);
  };
  best('Foulée la plus longue', (r) => r.stride_m, 1, ' m');
  best('Rapport vertical le plus bas', (r) => r.vertical_ratio, -1, ' %');
  best('Cadence la plus haute', (r) => r.cadence, 1, '');
  best('Contact au sol le plus court', (r) => r.ground_contact_ms, -1, ' ms');
  const total = rows.reduce((t, r) => t + (r.duration_s ?? 0), 0);
  const runTotal = runs.reduce((t, r) => t + (r.duration_s ?? 0), 0);
  out.push(
    `- Durée totale ${clock(total)}, dont ${clock(runTotal)} de course (${Math.round((runTotal / total) * 100)} %).`,
  );
  return out.join('\n');
}

/** Texte du document complété par les calculs, s'il contient un tableau des intervalles. */
export function withIntervalAnalysis(text: string): string {
  const rows = parseIntervalTable(text);
  const summary = rows ? intervalSummary(rows) : null;
  return summary ? `${summary}\n\n${text}` : text;
}
