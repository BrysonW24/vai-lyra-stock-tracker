'use client';

import { useState } from 'react';
import { TrendingUp } from 'lucide-react';
import { Action, GroupLabel, HeadlineFigure, IconTile, Notice, SourceLine } from '@/components/ScreenKit';
import { Sentences } from '@/components/Sentences';
import { Chips } from '@/components/ScreenKitForms';
import { LocalTime } from '@/components/LocalTime';
import { SourceLink } from '@/components/SourceLink';
import { TickerLogo } from '@/components/TickerLogo';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { COMPANY_NOT_CHECKED, subjectParts, type IndexNames } from '@/lib/stored-subject';
import { DEFAULT_DAY_ZONE, localDayIso } from '@/lib/local-day';
import type { StoredRow, StoredTableData } from '@/lib/stored-tables';

const FIRST = 10;
const STEP = 10;
const NEWEST: Record<string, string> = {
  market_events: 'Newest market event',
  event_risks: 'Newest event risk',
  fundamental_snapshots: 'Newest fundamentals snapshot',
  valuation_metrics: 'Newest valuation',
};
const DAY = new Intl.DateTimeFormat('en-AU', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });
const SHORT = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const text = (value: unknown) => (value == null || value === '' ? '-' : Array.isArray(value) ? value.join(', ') : String(value));
const round = (n: number) => Number(n.toFixed(2));
// The sign comes from the rounded figure, so -0.001 reads 0%, never "-0%".
const sign = (n: number) => { const r = round(n); return `${r > 0 ? '+' : r < 0 ? '-' : ''}${Math.abs(r)}%`; };
const DIRECTION: Record<string, string> = { up: 'Up', down: 'Down', flat: 'Flat', rise: 'Up', fall: 'Down' };
const NUMBERS = new Set(['move_pct', 'market_cap', 'revenue_growth_yoy', 'gross_margin', 'pe_ratio', 'price_to_sales', 'rule_of_40']);
/** One stored value as the opened row says it: codes in words, numbers rounded like the row above. */
function cell(table: StoredTableData['spec']['table'], key: string, value: unknown, region: unknown, subject: unknown, indexes: IndexNames): string {
  if (table === 'market_events' && key === 'subject') return subjectParts(subject, region, indexes).name;
  // The same region the row's own line gives: an index reads its market ("Taiwan"), never the session it is filed under.
  if (table === 'market_events' && key === 'region') return subjectParts(subject, region, indexes).region || '-';
  if (key === 'direction' && typeof value === 'string') return DIRECTION[value.toLowerCase()] ?? value.charAt(0).toUpperCase() + value.slice(1).replace(/[_-]+/g, ' ');
  if (NUMBERS.has(key) && typeof value === 'number') return String(round(value) + 0);
  return text(value);
}

/** Company and industry by ticker, from the scan list. */
type Names = Record<string, { company?: string; industry?: string }>;

/** The ticker a row is about, when it is about one name. */
function tickerOf(table: StoredTableData['spec']['table'], row: StoredRow, indexes: IndexNames): string {
  if (table !== 'market_events') return typeof row.symbol === 'string' ? row.symbol : '';
  const part = subjectParts(row.subject, row.region, indexes);
  return part.kind ? '' : part.name;
}

/** What one stored row says in a line: a title, a muted line under it, and a value with its tone. */
function line(spec: StoredTableData['spec'], row: StoredRow, names: Names, indexes: IndexNames): { title: string; support: string; value: string; tone: 'up' | 'down' | 'flat' } {
  const table = spec.table;
  const known = names[tickerOf(table, row, indexes)];
  const who = [known?.company, known?.industry].filter(Boolean).join(' · ');
  if (table === 'market_events') {
    const part = subjectParts(row.subject, row.region, indexes);
    // A fall from a high is not a day's move, so every row says which it is.
    const measured = spec.columns.find((c) => c.key === 'kind')?.words?.[String(row.kind)];
    // A coming date has no move stored: nothing is not 0, so the row shows the dash.
    const move = typeof row.move_pct === 'number' ? row.move_pct : typeof row.move_pct === 'string' && row.move_pct.trim() ? Number(row.move_pct) : Number.NaN;
    return {
      title: part.name,
      // A known name reads as company and industry; a one-day move goes without saying under its day.
      support: (who && !part.kind ? [who, measured === 'One day' ? '' : measured] : [part.kind, part.region, measured, row.company_check === 'unread' && 'Company not checked']).filter(Boolean).join(' · '),
      value: Number.isFinite(move) ? sign(move) : '-',
      tone: !Number.isFinite(move) || move === 0 ? 'flat' : move > 0 ? 'up' : 'down',
    };
  }
  if (table === 'event_risks') return { title: text(row.symbol), support: who || 'Event risk', value: text(row.event_risk), tone: row.event_risk === 'elevated' ? 'down' : 'flat' };
  if (table === 'fundamental_snapshots') {
    return { title: text(row.symbol), support: who || text(row.company_name), value: typeof row.market_cap === 'number' ? `US$${round(row.market_cap).toLocaleString('en-US')} bn` : '-', tone: 'flat' };
  }
  return { title: text(row.symbol), support: [known?.company, text(row.valuation_flag)].filter(Boolean).join(' · '), value: typeof row.pe_ratio === 'number' ? `P/E ${round(row.pe_ratio)}` : '-', tone: 'flat' };
}

/** A calendar day. Dates stored as days stay as they are; a stored time is placed on the reader's own day. */
const dayOf = (spec: StoredTableData['spec'], row: StoredRow, zone?: string | null): string => {
  const raw = spec.table === 'market_events' ? row.session_date : spec.table === 'event_risks' ? row.risk_date : row[spec.readAt];
  if (typeof raw !== 'string' || !raw) return '';
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : Number.isNaN(Date.parse(raw)) ? raw.slice(0, 10) : localDayIso(new Date(raw), zone);
};

/**
 * The stored tables, one tab at a time: a headline figure for the newest row, rows under their day that open
 * to every column and the original source, and Show older. Solo has no database and says so.
 */
export function StoredDataView({ tables, zone = DEFAULT_DAY_ZONE, names = {}, indexes = {} }: {
  tables: StoredTableData[]; zone?: string | null; names?: Names;
  /** The indexes a market event can be about, by stored code, so a row reads "Taiex" and never "^TWII". */
  indexes?: IndexNames;
}) {
  const [tab, setTab] = useState(tables[0]?.spec.table ?? '');
  const [shown, setShown] = useState(FIRST);
  const [open, setOpen] = useState<string | null>(null);
  const solo = !isSupabaseConfigured();
  const current = tables.find((t) => t.spec.table === tab) ?? tables[0];
  if (!current) return null;
  const allDown = tables.every((t) => t.unavailable);
  const { spec, rows, readAt, unavailable } = current;
  const visible = rows.slice(0, shown);
  const days = new Map<string, StoredRow[]>();
  for (const row of visible) {
    const key = dayOf(spec, row, zone);
    days.set(key, [...(days.get(key) ?? []), row]);
  }
  // Newest day first, whatever order the rows arrived in; rows keep their order within a day.
  const orderedDays = [...days].sort(([a], [b]) => b.localeCompare(a));
  // A coming date is stored under its future day, so it is never the newest thing that happened.
  const newestDay = rows.filter((row) => !(spec.table === 'market_events' && row.kind === 'scheduled')).map((row) => dayOf(spec, row, zone)).filter(Boolean).sort().pop();
  // Whose figures the rows are, named on the view and not only on a press: each row holds its own source.
  const sources = spec.table === 'fundamental_snapshots' ? [...new Set(rows.map((row) => (typeof row.source_name === 'string' ? row.source_name.trim() : '')).filter(Boolean))].sort() : [];

  // The finding leads (v3 review, money screens, 5): the newest day stored, above the tables to pick from. The card
  // is drawn for every table, so the tabs under it stay where they are when a reader taps to an empty table or one
  // that cannot be read; its words then say which, and are not said again below.
  const lead = allDown ? null : (
    <section className="terminal-panel rounded-panel p-4" aria-label={NEWEST[spec.table]}>
      {unavailable ? (
        <>
          <HeadlineFigure label={NEWEST[spec.table]} value="Not read" />
          <p className="mt-1 text-xs text-ink-3"><Sentences plain headline="This table cannot be read just now." lines={['Lyra shows nothing rather than guess.']} /></p>
        </>
      ) : rows.length === 0 ? (
        <>
          <HeadlineFigure label={NEWEST[spec.table]} value="None yet" />
          <p className="mt-1 text-xs text-ink-3"><Sentences plain headline="Nothing stored here yet." lines={['The job that fills it has not written a row.']} /></p>
        </>
      ) : (
        <>
          <HeadlineFigure label={NEWEST[spec.table]} value={newestDay ? SHORT.format(new Date(`${newestDay}T12:00:00Z`)) : '-'} />
          {readAt && <p className="mt-1 text-xs text-ink-3">{/^\d{4}-\d{2}-\d{2}$/.test(readAt) ? 'The day Lyra stored it' : <>{spec.writtenWord} <LocalTime iso={readAt} /></>}</p>}
        </>
      )}
    </section>
  );

  return (
    <div className="space-y-3">
      {lead}
      <Chips oneRow label="Stored tables" value={spec.table}
        onChange={(value) => { setTab(value as typeof tab); setShown(FIRST); setOpen(null); }}
        options={tables.map((t) => ({ value: t.spec.table, label: t.spec.title }))} />
      {allDown ? (
        solo ? (
          <>
            <Notice headline="Solo stores no data." lines={['These tables fill only on the full site.']} />
            <SourceLine words="Nothing is shown here until it is real" />
          </>
        ) : (
          <>
            <Notice kind="trouble" headline="This page did not load." lines={['Nothing is shown rather than something out of date.']} />
            <Action quiet wide onClick={() => window.location.reload()}>Try again</Action>
            <SourceLine words="If a last good read is kept, it shows here with its time" />
          </>
        )
      ) : (
        <>
          {unavailable || rows.length === 0 ? null : (
            <>
              {orderedDays.map(([day, dayRows]) => (
                <section key={day || 'undated'} className="space-y-2" aria-label={day ? DAY.format(new Date(`${day}T12:00:00Z`)) : 'Undated'}>
                  {day && <GroupLabel>{DAY.format(new Date(`${day}T12:00:00Z`))}</GroupLabel>}
                  <ul className="terminal-panel rounded-panel px-4">
                    {dayRows.map((row, i) => {
                      const key = `${spec.table}:${day}:${i}`;
                      const say = line(spec, row, names, indexes);
                      const ticker = tickerOf(spec.table, row, indexes);
                      // A theme or an index is not a company: it takes the render's tile, not a logo.
                      const group = spec.table === 'market_events' && Boolean(subjectParts(row.subject, row.region, indexes).kind);
                      const isOpen = open === key;
                      return (
                        <li key={key} className="border-b border-line last:border-b-0">
                          <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}
                            className="flex min-h-[52px] w-full items-center gap-3 py-2 text-left">
                            {group ? <IconTile icon={TrendingUp} row /> : names[ticker] ? <TickerLogo symbol={ticker} companyName={names[ticker]?.company ?? ticker} size={36} drawn /> : null}
                            {/* Nothing is cut: a long line wraps at its words, and a figure with no room beside them goes under. */}
                            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
                              <span className="min-w-min flex-1">
                                <span className="block text-body font-semibold text-ink">{say.title}</span>
                                {say.support && <span className="block text-xs text-ink-3">{say.support}</span>}
                              </span>
                              <span className={`ml-auto shrink-0 font-mono text-body font-semibold ${say.tone === 'up' ? 'text-positive' : say.tone === 'down' ? 'text-negative' : 'text-ink'}`}>{say.value}</span>
                            </span>
                          </button>
                          {isOpen && (
                            <div className="space-y-1 pb-3 text-sub text-ink-2">
                              {spec.columns.map((c) => (
                                <p key={c.key}><span className="text-ink-3">{c.label}: </span>{c.words?.[String(row[c.key])] ?? cell(spec.table, c.key, row[c.key], row.region, row.subject, indexes)}</p>
                              ))}
                              {row.company_check === 'unread' && <p>{COMPANY_NOT_CHECKED}</p>}
                              {typeof row.market_cap_note === 'string' && <p className="text-ink-3">{row.market_cap_note}</p>}
                              {spec.rowProvenance && (
                                <SourceLink
                                  name={typeof row.source_name === 'string' && row.source_name ? row.source_name : 'Source unspecified'}
                                  href={typeof row.source_url === 'string' ? row.source_url : null}
                                  readAt={typeof row.read_at === 'string' ? row.read_at : null}
                                />
                              )}
                              {spec.table === 'event_risks' && Array.isArray(row.source_event_ids) && row.source_event_ids.length > 0 && (
                                <p className="text-xs text-ink-3">Events {row.source_event_ids.join(', ')}</p>
                              )}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
              {rows.length > shown && <Action quiet wide onClick={() => setShown((n) => n + STEP)}>Show older</Action>}
            </>
          )}
          <SourceLine words={sources.length ? `${spec.source} · From ${sources.join(', ')}` : spec.source} />
        </>
      )}
    </div>
  );
}
