import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { SimpleMarkets, type MarketsRead, type RegionLines } from '@/components/simple/SimpleMarkets';
import { getDashboardData } from '@/lib/data';
import type { WorldCardRow } from '@/lib/world/text';

export const metadata = { title: 'Visual library: Markets' };

/** A fixed moment for the made-up closes: Thu 17 Dec 2026, 4pm in Sydney. */
const NOW = Date.parse('2026-12-17T05:00:00Z');
const DAY = '2026-12-16';
const row = (region: WorldCardRow['region'], label: string, index: string, symbol: string, change: string, more: Partial<WorldCardRow> = {}): WorldCardRow => ({
  region, label, index, symbol, change, tone: change.startsWith('-') ? 'down' : 'up', trading: false, day: 'Wed 16 Dec close', session: DAY, since: null, ...more,
});
const ROWS: WorldCardRow[] = [
  row('asia', 'Asia', 'Nikkei 225', '^N225', '+0.8%'),
  row('europe', 'Europe', 'STOXX 600', '^STOXX', '-0.1%'),
  row('us', 'United States', 'S&P 500', '^GSPC', '+0.6%'),
  row('australia', 'Australia', 'ASX 200', '^AXJO', '+0.4%'),
];
const closes = (count: number) => Array.from({ length: count }, (_, i) => 100 + ((i * 7) % 11) - i / 4);
const LINES: RegionLines = Object.fromEntries(ROWS.map(({ symbol }) => [symbol!, { symbol: symbol!, closes: closes(30), from: '2026-11-05', to: DAY }]));
const card = (rows: WorldCardRow[]): MarketsRead => ({ status: 'stored', card: { asOf: '2026-12-17T04:55:00Z', freshUntil: '2026-12-17T05:25:00Z', rows } });

/** Made-up closes: every state the card has, the widest moves, other days, stand-in indexes and a region not read. */
const STATES: Array<[string, MarketsRead, RegionLines]> = [
  ['waiting', { status: 'loading' }, {}],
  ['drawn', card(ROWS), LINES],
  ['no-lines', card(ROWS), {}],
  ['some-lines', card(ROWS), { '^AXJO': LINES['^AXJO']!, '^GSPC': { symbol: '^GSPC', closes: closes(12), from: '2026-12-01', to: DAY } }],
  ['wide-moves', card(ROWS.map((entry) => ({ ...entry, change: '-10.4%', tone: 'down' as const }))), LINES],
  ['other-days', card([
    { ...ROWS[0]!, session: '2026-12-15', day: 'Tue 15 Dec close' },
    { ...ROWS[1]!, since: 'Mon, 14 Dec' },
    ROWS[2]!,
    { ...ROWS[3]!, trading: true, session: '2026-12-17', day: 'Thu 17 Dec session' },
  ]), LINES],
  // The longest last line the board can give (85 letters): Australia read while open (the board is no longer fresh),
  // and the two longest names each on another day.
  ['long-last-line', { status: 'stored', card: { asOf: '2026-12-17T04:55:00Z', freshUntil: '2026-12-17T04:56:00Z', rows: ROWS.map((entry) => (
    entry.region === 'australia' ? { ...entry, trading: true }
      : entry.region === 'europe' ? { ...entry, since: 'Mon 14 Dec' }
        : entry.region === 'us' ? { ...entry, session: '2026-11-26', day: 'Thu 26 Nov close' }
          : entry
  )) } }, LINES],
  ['stand-ins', card([
    // The longest names a region can stand in with, and the widest that are written whole.
    row('asia', 'Asia', 'Shanghai Composite', '000001.SS', '-10.4%'),
    row('europe', 'Europe', 'Euro Stoxx 50', '^STOXX50E', '-10.4%'),
    row('us', 'United States', 'IPC Mexico', '^MXX', '-10.4%'),
    row('australia', 'Australia', 'ASX 200 tech', '^AXIJ', '-10.4%'),
  ]), {}],
  ['not-read', card([ROWS[0]!, { region: 'europe', label: 'Europe', index: null, symbol: null, change: null, tone: 'flat', trading: false, day: 'No index close read', session: null, since: null }, ROWS[3]!]), LINES],
  ['failed', { status: 'failed' }, {}],
  ['empty', { status: 'empty' }, {}],
];

/** Home's own card with made-up closes, so a browser can measure it (tests/e2e/markets-fit.e2e.ts). Nothing links here. */
export default async function VisualLibraryMarketsPage() {
  return (
    <AppShell data={await getDashboardData()}>
      <div className="grid min-w-0 grid-cols-1 gap-[12px] pb-28 xl:pb-6">
        <PageHeader title="Markets" sub="Made-up closes, for measuring" backHref="/visual-library" />
        {STATES.map(([name, read, lines]) => <div key={name} data-markets={name}><SimpleMarkets read={read} lines={lines} nowMs={NOW} /></div>)}
      </div>
    </AppShell>
  );
}
