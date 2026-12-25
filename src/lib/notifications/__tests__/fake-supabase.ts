/**
 * Shared in-memory Supabase fake for the notification dispatch tests. Just the query chains
 * dispatch.ts uses - thenable builders over plain row arrays, one FakeQuery per .from() call.
 *
 * Two deliberate pieces of realism:
 *  - update(...).select() returns the UPDATED rows (PostgREST semantics) - the release path's
 *    atomic claim depends on seeing which rows it actually claimed.
 *  - insert() fails with Postgres error 23505 when the row's idempotency_key already exists in
 *    the table, mirroring prod's uq_notification_deliveries_idem unique index - the retry
 *    claim's exactly-once property depends on the second insert failing.
 */

export type Row = Record<string, unknown>;

let rowSeq = 0;

export class FakeQuery {
  private filters: Array<(row: Row) => boolean> = [];
  private patch: Row | null = null;
  private inserted: Row | null = null;
  private conflict: string[] | null = null;
  private removing = false;
  private max: number | null = null;
  private selectAfterWrite = false;

  constructor(private readonly rows: Row[]) {}

  select(_columns?: string) {
    if (this.patch || this.inserted) this.selectAfterWrite = true;
    return this;
  }
  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }
  neq(column: string, value: unknown) {
    this.filters.push((row) => row[column] !== value);
    return this;
  }
  in(column: string, values: unknown[]) {
    this.filters.push((row) => values.includes(row[column]));
    return this;
  }
  gte(column: string, value: string) {
    this.filters.push((row) => String(row[column] ?? '') >= value);
    return this;
  }
  lt(column: string, value: string) {
    this.filters.push((row) => String(row[column] ?? '') < value);
    return this;
  }
  lte(column: string, value: string) {
    this.filters.push((row) => String(row[column] ?? '') <= value);
    return this;
  }
  private orderBy: Array<{ column: string; ascending: boolean }> = [];
  private from = 0;
  private to: number | null = null;
  order(column?: string, options?: { ascending?: boolean }) {
    if (column) this.orderBy.push({ column, ascending: options?.ascending !== false });
    return this;
  }
  range(from: number, to: number) {
    this.from = from;
    this.to = to;
    return this;
  }
  limit(count: number) {
    this.max = count;
    return this;
  }
  update(patch: Row) {
    this.patch = patch;
    return this;
  }
  insert(row: Row | Row[]) {
    this.inserted = Array.isArray(row) ? row[0] : row;
    return this;
  }
  /** Writes over the row whose `onConflict` columns match, or adds one. */
  upsert(row: Row, options: { onConflict: string }) {
    this.conflict = options.onConflict.split(',');
    return this.insert(row);
  }
  delete() {
    this.removing = true;
    return this;
  }
  private matches(): Row[] {
    const filtered = this.rows.filter((row) => this.filters.every((filter) => filter(row)));
    for (const { column, ascending } of [...this.orderBy].reverse()) {
      filtered.sort((a, b) => String(a[column] ?? '').localeCompare(String(b[column] ?? '')) * (ascending ? 1 : -1));
    }
    // Like PostgREST: an unpaged read is silently cut at 1,000 rows.
    if (this.to !== null) return filtered.slice(this.from, this.to + 1);
    return filtered.slice(0, this.max ?? 1000);
  }
  private run(): { data: Row[] | null; error: { code?: string; message: string } | null } {
    if (this.removing) {
      const gone = new Set(this.matches());
      this.rows.splice(0, this.rows.length, ...this.rows.filter((row) => !gone.has(row)));
      return { data: null, error: null };
    }
    const written = this.inserted;
    const kept = written && this.conflict ? this.rows.find((row) => this.conflict!.every((column) => row[column] === written[column])) : undefined;
    if (kept) {
      Object.assign(kept, written);
      return { data: this.selectAfterWrite ? [kept] : null, error: null };
    }
    if (this.inserted) {
      // Simulate the unique index on idempotency_key: a second insert with the same
      // non-null key fails 23505, exactly like prod after migration 051.
      // notification_events also has a partial unique (user_id, dedupe_key) index.
      const claim = this.inserted;
      if (claim.dedupe_key != null && this.rows.some(r => r.user_id === claim.user_id && r.dedupe_key === claim.dedupe_key)) {
        return {data:null, error:{code:'23505', message:'duplicate event'}};
      }
      const key = this.inserted.idempotency_key;
      if (key != null && this.rows.some((row) => row.idempotency_key === key)) {
        return {
          data: null,
          error: { code: '23505', message: 'duplicate key value violates unique constraint "uq_notification_deliveries_idem"' },
        };
      }
      rowSeq += 1;
      const stored = { id: `row-${rowSeq}`, created_at: new Date().toISOString(), ...this.inserted };
      this.rows.push(stored);
      return { data: this.selectAfterWrite ? [stored] : null, error: null };
    }
    if (this.patch) {
      // Capture matches BEFORE assigning - the patch may un-match the filter (that is the
      // whole point of the status='held' -> 'releasing' claim) and PostgREST returns the rows
      // the UPDATE affected, post-update.
      const hit = this.matches();
      for (const row of hit) Object.assign(row, this.patch);
      return { data: this.selectAfterWrite ? hit : null, error: null };
    }
    return { data: this.matches(), error: null };
  }
  maybeSingle(): Promise<{ data: Row | null; error: null }> {
    return Promise.resolve({ data: this.matches()[0] ?? null, error: null });
  }
  single(): Promise<{ data: Row | null; error: { code?: string; message: string } | null }> {
    const result = this.run();
    const row = result.data?.[0] ?? null;
    return Promise.resolve({ data: row, error: result.error ?? (row ? null : { message: 'no rows' }) });
  }
  then<T>(resolve: (value: { data: Row[] | null; error: { code?: string; message: string } | null }) => T): Promise<T> {
    return Promise.resolve(resolve(this.run()));
  }
}

export function fakeSupabase(tables: Record<string, Row[]>) {
  return {
    from: (table: string) => new FakeQuery(tables[table] ?? (tables[table] = [])),
  };
}

export const SLACK_WEBHOOK = 'https://hooks.slack.com/services/T111/B222/secretsecretsecret';

/** One user, one verified Slack channel, quiet hours off - the minimal deliverable setup. */
export function baseTables(): Record<string, Row[]> {
  return {
    user_alert_preferences: [
      { user_id: 'u1', quiet_hours_enabled: false, slack_enabled: true, min_signal_score: 40, alert_mode: 'live' },
    ],
    notification_channels: [
      { id: 'ch-1', user_id: 'u1', channel_type: 'slack', destination: SLACK_WEBHOOK, is_active: true, is_verified: true },
    ],
    profiles: [],
    push_subscriptions: [],
    notification_events: [],
    notification_deliveries: [],
  };
}

export function eventRow(id: string, overrides: Row = {}): Row {
  return {
    id,
    type: 'signal_alert',
    severity: 'medium',
    user_id: 'u1',
    title: 'NVDA signal',
    body: 'NVDA entered the reset band.',
    trigger_reason: 'score crossed 80',
    evidence_refs: [],
    relevance_score: 90,
    dedupe_key: `signal_alert:nvda:${id}`,
    idempotency_key: `${id}:event`,
    url: '/tickers/NVDA',
    created_at: new Date().toISOString(),
    ...overrides,
  };
}
