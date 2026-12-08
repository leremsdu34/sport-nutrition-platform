/**
 * Faux client Supabase en mémoire (tests du gestionnaire HTTP) : sous-ensemble du query builder
 * utilisé par le coach. Pas de RLS : les tests vérifient les écritures du serveur.
 */
type Row = Record<string, unknown>;
type Filter = (r: Row) => boolean;

export class FakeDb {
  tables: Record<string, Row[]> = {};
  seq = 0;
  rpc: Record<string, unknown> = {};
  /** Fichiers du stockage : « bucket/chemin » → taille. */
  files = new Map<string, number>();
  uploadError: { message: string } | null = null;
  rows(t: string) {
    this.tables[t] ??= [];
    return this.tables[t];
  }
}

type Result = { data: unknown; error: unknown; count?: number | null };

class Query implements PromiseLike<Result> {
  private filters: Filter[] = [];
  private op: 'select' | 'insert' | 'update' | 'delete' = 'select';
  private values: Row | Row[] | null = null;
  private mode: 'many' | 'single' | 'maybe' = 'many';
  private head = false;
  private lim: number | null = null;
  private orderBy: { col: string; asc: boolean } | null = null;
  private returning = false;
  constructor(
    private db: FakeDb,
    private table: string,
  ) {}
  select(_cols?: string, opts?: { count?: string; head?: boolean }) {
    if (this.op === 'select') this.op = 'select';
    else this.returning = true;
    this.head = opts?.head ?? false;
    return this;
  }
  insert(v: Row | Row[]) {
    this.op = 'insert';
    this.values = v;
    return this;
  }
  update(v: Row) {
    this.op = 'update';
    this.values = v;
    return this;
  }
  delete() {
    this.op = 'delete';
    return this;
  }
  eq(c: string, v: unknown) {
    this.filters.push((r) => r[c] === v);
    return this;
  }
  neq(c: string, v: unknown) {
    this.filters.push((r) => r[c] !== v);
    return this;
  }
  gte(c: string, v: string) {
    this.filters.push((r) => String(r[c]) >= v);
    return this;
  }
  lte(c: string, v: string) {
    this.filters.push((r) => String(r[c]) <= v);
    return this;
  }
  lt(c: string, v: string) {
    this.filters.push((r) => String(r[c]) < v);
    return this;
  }
  not(c: string, op: 'is', v: null) {
    void op;
    this.filters.push((r) => r[c] !== v && r[c] !== undefined);
    return this;
  }
  is(c: string, v: null) {
    this.filters.push((r) => r[c] === v || r[c] === undefined);
    return this;
  }
  in(c: string, vs: unknown[]) {
    this.filters.push((r) => vs.includes(r[c]));
    return this;
  }
  order(col: string, o?: { ascending?: boolean }) {
    this.orderBy = { col, asc: o?.ascending ?? true };
    return this;
  }
  limit(n: number) {
    this.lim = n;
    return this;
  }
  single() {
    this.mode = 'single';
    return this;
  }
  maybeSingle() {
    this.mode = 'maybe';
    return this;
  }
  private exec() {
    const rows = this.db.rows(this.table);
    const match = (r: Row) => this.filters.every((f) => f(r));
    let out: Row[];
    if (this.op === 'insert') {
      const list = Array.isArray(this.values) ? this.values : [this.values as Row];
      out = list.map((v) => {
        this.db.seq += 1;
        const row = {
          id: `00000000-0000-4000-8000-${String(this.db.seq).padStart(12, '0')}`,
          created_at: new Date(Date.UTC(2026, 11, 1, 8, 0, this.db.seq)).toISOString(),
          ...v,
        };
        rows.push(row);
        return row;
      });
    } else if (this.op === 'update') {
      out = rows.filter(match);
      for (const r of out) Object.assign(r, this.values);
    } else if (this.op === 'delete') {
      out = rows.filter(match);
      this.db.tables[this.table] = rows.filter((r) => !match(r));
    } else {
      out = rows.filter(match);
      if (this.orderBy) {
        const { col, asc } = this.orderBy;
        out = [...out].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : 1) * (asc ? 1 : -1));
      }
      if (this.lim !== null) out = out.slice(0, this.lim);
    }
    const count = out.length;
    if (this.head) return { data: null, error: null, count };
    if (this.mode === 'single')
      return out[0] ? { data: out[0], error: null } : { data: null, error: new Error('no row') };
    if (this.mode === 'maybe') return { data: out[0] ?? null, error: null };
    return { data: out, error: null, count };
  }
  then<A = Result, B = never>(
    ok?: ((v: Result) => A | PromiseLike<A>) | null,
    ko?: ((e: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return Promise.resolve(this.exec() as Result).then(ok, ko);
  }
}

export function fakeClient(db: FakeDb, userId: string | null) {
  return {
    from: (t: string) => new Query(db, t),
    rpc: async (name: string) => ({ data: db.rpc[name] ?? null, error: null }),
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, bytes: Uint8Array) => {
          if (db.uploadError) return { data: null, error: db.uploadError };
          db.files.set(`${bucket}/${path}`, bytes.length);
          return { data: { path }, error: null };
        },
        remove: async (paths: string[]) => {
          for (const p of paths) db.files.delete(`${bucket}/${p}`);
          return { data: [], error: null };
        },
      }),
    },
    auth: {
      getUser: async () =>
        userId
          ? { data: { user: { id: userId } }, error: null }
          : { data: { user: null }, error: new Error('jwt') },
    },
  };
}
