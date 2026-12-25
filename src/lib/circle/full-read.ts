/**
 * The Full read: everything the Telegram reads leave out, for the page their button opens (/updates/read).
 *
 * The same stored inputs as the message, as rows for the kit in place of lines of text, with no character
 * limit. The page draws the world board itself (exchanges, tech names, rates, currencies and commodities),
 * so it is not repeated here. A section with nothing to show is left out. It describes and never advises.
 *
 * `marketSections` is the same for every reader. `ownSections` names the reader's own companies and the
 * day's setups, so it is built only for someone signed in.
 */
import { HOURLY_SCREEN_LINES } from '@/lib/bar-basis';
import { nextAbsRelease, nextRbaDecision } from '@/lib/economy/release-dates';
import { edgarFilingUrl, type FilingRow } from '@/lib/investor-filings';
import type { MarketQuote } from '@/lib/market/quote';
import { SYDNEY } from '@/lib/notifications/briefing-mode';
import { mayName } from '@/lib/small-names';
import type { InstrumentMove, WorldSnapshot } from '@/lib/world/compute';
import { WORLD_INSTRUMENTS } from '@/lib/world/instruments';
import { sessionLabel } from '@/lib/world/text';
import { getInvestors } from '@/lib/world-radar';
import { addDays, articles, companyReports, day, dollars, finite, https, inPast, nameDays, ordinal, signed, valid, type Inputs, type NameDay } from './briefing-edition';
import { usSession, type CapMove } from './pulse-inputs';

type Tone = 'up' | 'down' | 'flat';
export type FullRow =
  | { kind: 'line'; name: string; value?: string; tone?: Tone; second?: string }
  | { kind: 'company'; symbol: string; company?: string; value: string; tone: Tone; note: string }
  | { kind: 'story'; title: string; meta: string; url: string };

export interface FullSection {
  id: string;
  title: string;
  rows: FullRow[];
  /** Small lines under the rows, one sentence each. */
  foot?: string[];
  /** The page that holds the rest of it. */
  more?: { label: string; href: string };
}

export interface Award {
  award_date: string;
  source_url: string;
  agency: string;
  recipient: string;
  amount_text: string;
}
export type MarketInputs = Omit<Inputs, 'previous' | 'scans' | 'prior'> & { awards?: Award[]; funds?: FilingRow[] };
export type OwnInputs = Pick<Inputs, 'scans' | 'prior' | 'companies' | 'earnings' | 'holdings' | 'watched'> & { world: WorldSnapshot | null; asx?: MarketQuote[] };

const tone = (n: number | null | undefined): Tone => (n && n > 0 ? 'up' : n && n < 0 ? 'down' : 'flat');
const words = (...parts: Array<string | null | undefined | false>) => parts.filter(Boolean).join(' · ');
const shown = (section: FullSection) => section.rows.length > 0;
/** "Mon 21 Dec, 5:00am", in Sydney. */
const time = (at: string) =>
  `${sessionLabel(new Date(at).toLocaleDateString('en-CA', { timeZone: SYDNEY }))}, ${new Date(at).toLocaleTimeString('en-AU', { timeZone: SYDNEY, hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '').toLowerCase()}`;
const change = (n: number) => ({ value: signed(n), tone: tone(n) });

function capRows(moves: CapMove[] | null | undefined, ms: number): FullRow[] {
  return (moves ?? []).flatMap((m): FullRow[] => {
    if (!valid(m.symbol) || !Number.isFinite(m.changePct) || !inPast(m.session, ms, 5 * day)) return [];
    // The headline names the company. Whether it moved the share is not known, so the row does not say it did.
    const news = m.news && inPast(m.news.at, ms, day) ? `In the news: ${m.news.text} (${m.news.source})` : m.newsRead === false ? 'News could not be read' : 'No news found';
    return [{ kind: 'company', symbol: m.symbol, company: m.name, ...change(m.changePct), note: words(news, m.trading ? 'Trading now' : sessionLabel(m.session)) }];
  });
}

function smallCaps(input: MarketInputs, ms: number, find: Find): FullSection {
  const small = find('^RUT');
  const large = find('^GSPC');
  const gap = small && large && small.change20d !== null && large.change20d !== null ? small.change20d - large.change20d : null;
  const index: FullRow[] = small && small.change1d !== null ? [{ kind: 'line', name: 'Russell 2000', ...change(small.change1d), second: words(sessionLabel(small.session), small.change5d !== null && `${signed(small.change5d)} over 5 sessions`) }] : [];
  if (index.length && gap !== null) index.push({ kind: 'line', name: 'Against the S&P 500', value: Math.abs(gap) < 0.05 ? 'Level' : `${Math.abs(gap).toFixed(1)} points ${gap > 0 ? 'ahead' : 'behind'}`, second: 'Over 20 sessions' });
  return { id: 'small-caps', title: 'Small caps', rows: [...index, ...capRows(input.smallCaps, ms)], more: { label: 'Small companies Lyra follows', href: '/small-caps' } };
}

function government(input: MarketInputs, ms: number, date: string): FullSection {
  const more = { label: 'All recent awards', href: '/awards' };
  const contracts = (input.govContracts?.items ?? []).flatMap((g): FullRow[] =>
    https(g.url) ? [{ kind: 'story', title: `${dollars(g.amountUsd)} to ${g.recipient}${g.purpose ? `: ${g.purpose}` : ''}`, meta: words(g.agency, sessionLabel(g.date)), url: g.url }] : [],
  );
  if (input.govContracts && contracts.length) return { id: 'government', title: 'Government spending', rows: contracts, foot: [input.govContracts.covers], more };
  // Without the week's largest contracts, the awards to the companies Lyra looks up by name.
  const awards = (input.awards ?? []).flatMap((a): FullRow[] => {
    const url = https(a.source_url);
    if (!url || !/^(www\.)?usaspending\.gov$/.test(url.hostname) || !url.pathname.startsWith('/award/') || !a.recipient || !a.agency || a.award_date > date) return [];
    if (!inPast(a.award_date, ms, 180 * day) || !/^\$[\d,.]+[KMBT]?$/.test(a.amount_text ?? '')) return [];
    return [{ kind: 'story', title: `US${a.amount_text} to ${a.recipient}`, meta: words(a.agency, sessionLabel(a.award_date)), url: url.href }];
  });
  return { id: 'government', title: 'Government spending', rows: awards.slice(0, 8), foot: ['US federal awards to the small companies Lyra looks up by name.'], more };
}

function themes(input: MarketInputs): FullSection {
  const list =
    input.themeRanks ??
    (input.world?.themes ?? [])
      .flatMap((t) => (t.avg5d === null ? [] : [{ label: t.label, avg5d: t.avg5d, count: t.count, down5d: t.down5d, rankWeekAgo: null as number | null }]))
      .sort((a, b) => b.avg5d - a.avg5d);
  const us = input.themesTo ?? usSession(input.world);
  return {
    id: 'themes',
    title: 'Themes over five sessions',
    rows: list.filter((t) => t.count >= 3).map((t) => ({ kind: 'line', name: t.label, ...change(t.avg5d), second: words(`${t.down5d} of ${t.count} fell`, t.rankWeekAgo !== null && `${ordinal(t.rankWeekAgo)} a week ago`) })),
    ...(us && { foot: [`US figures are from ${sessionLabel(us)}.`] }),
    more: { label: 'Explore themes', href: '/themes' },
  };
}

const REGION: Record<string, string> = { us: 'US', europe: 'Europe', asia: 'Asia', australia: 'Australia' };

/** A recorded move's name: a theme and its region, an exchange, or a company. */
function subject(input: MarketInputs, id: string): string {
  const theme = /^theme:([a-z0-9-]+):([a-z]+)$/.exec(id);
  if (theme) {
    const plain = theme[1]!.replace(/-/g, ' ');
    return `${plain[0]!.toUpperCase()}${plain.slice(1)}, ${REGION[theme[2]!] ?? theme[2]}`;
  }
  return WORLD_INSTRUMENTS.find((i) => i.symbol === id)?.label ?? (input.companies ?? []).find((r) => r.symbol === id)?.company_name ?? id;
}

function bigMoves(input: MarketInputs, ms: number): FullSection {
  const rows = (input.events ?? [])
    .flatMap((e) => {
      const move = finite(e.move_pct);
      return move !== null && e.kind !== 'scheduled' && inPast(e.session_date, ms, 3 * day) ? [{ e, size: Math.abs(move) }] : [];
    })
    .sort((a, b) => b.size - a.size)
    .slice(0, 10)
    .map(({ e, size }): FullRow => {
      const fell = e.kind === 'drawdown' || e.direction === 'down';
      return {
        kind: 'line',
        name: subject(input, e.subject),
        value: `${fell ? '-' : '+'}${size.toFixed(1)}%`,
        tone: fell ? 'down' : 'up',
        second: words(e.kind === 'drawdown' ? 'Below its high' : 'On the day', sessionLabel(e.session_date), (e.thread_day ?? 1) >= 2 && `${ordinal(e.thread_day!)} session running`),
      };
    });
  return { id: 'big-moves', title: 'Big moves', rows };
}

type Find = (symbol: string) => InstrumentMove | undefined;
/** The exchanges the ASX 200's 20 sessions are placed among. */
const COMPARED = ['^AXJO', '^GSPC', '^STOXX', '^FTSE', '^GDAXI', '^N225', '^HSI', '^KS11', '000001.SS', '^TWII', '^NSEI'];

function australia(find: Find): FullSection {
  const markets = COMPARED.flatMap((symbol) => {
    const move = find(symbol);
    return move && move.change20d !== null ? [{ symbol, label: move.label, change20d: move.change20d }] : [];
  }).sort((a, b) => b.change20d - a.change20d);
  const place = markets.findIndex((m) => m.symbol === '^AXJO') + 1;
  const dollar = find('AUDUSD=X');
  const rows: FullRow[] = markets.map((m, i) => ({ kind: 'line', name: `${i + 1}. ${m.label}`, ...change(m.change20d) }));
  if (dollar && dollar.change20d !== null) rows.push({ kind: 'line', name: 'Australian dollar, in US dollars', ...change(dollar.change20d) });
  return {
    id: 'australia',
    title: 'How Australia compares over 20 sessions',
    rows: place && markets.length >= 5 ? rows : [],
    foot: [`The ASX 200 is ${ordinal(place)} of ${markets.length}.`],
    more: { label: 'Australian economy', href: '/economy' },
  };
}

const DID: Record<string, string> = { new: 'opened', increase: 'added to', reduce: 'cut' };

/** What companies filed, then what funds reported holding: a position is as it stood when the quarter ended. */
function filings(input: MarketInputs, ms: number): FullSection {
  const deals = companyReports({ reports: input.reports, previous: new Set() }, ms)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8)
    .map((r): FullRow => ({ kind: 'story', title: `${(input.companies ?? []).find((c) => c.symbol === r.symbols[0])?.company_name ?? r.symbols[0]} ${r.said}`, meta: words('SEC filing', sessionLabel(r.at.slice(0, 10))), url: r.key }));
  const held = (input.funds ?? [])
    .flatMap((f) => {
      const url = edgarFilingUrl(f.cik, f.accession);
      const firm = getInvestors().find((m) => m.id === f.manager_id)?.firm;
      if (!url || !firm || !/^13F-HR/.test(f.form) || f.period_end > f.filing_date || !inPast(f.filing_date, ms, 110 * day) || !inPast(f.period_end, ms, 200 * day) || !Array.isArray(f.positions)) return [];
      return f.positions.flatMap((p) => {
        const did = DID[p.action];
        const share = finite(p.weight_pct);
        return did && p.symbol && valid(p.symbol) && share !== null && share >= 0.1 && share <= 100 ? [{ at: f.filing_date, share, row: { kind: 'story', title: `${firm} ${did} ${p.symbol}`, meta: words(`At ${sessionLabel(f.period_end).replace(/^\w+,? /, '')}`, `${share.toFixed(1)}% of its reported shares`), url } as FullRow }] : [];
      });
    })
    .sort((a, b) => b.at.localeCompare(a.at) || b.share - a.share)
    .slice(0, 10)
    .map((h) => h.row);
  return {
    id: 'filings',
    title: 'Deals and fund positions',
    rows: [...deals, ...held],
    foot: held.length ? ['A fund reports its positions up to 45 days after the quarter ends, so it may have changed them since.'] : undefined,
    more: { label: 'Smart money', href: '/smart-money' },
  };
}

function listings(input: MarketInputs, date: string): FullSection {
  const rows = (input.ipos ?? [])
    .filter((r) => r.company_name && r.ipo_date && r.ipo_date >= addDays(date, -7) && r.ipo_date <= addDays(date, 14) && (r.ipo_date >= date || /priced|recent/i.test(r.status ?? '')))
    .sort((a, b) => a.ipo_date!.localeCompare(b.ipo_date!))
    .slice(0, 12)
    .map((r): FullRow => {
      const price = finite(r.offer_price);
      const ahead = r.ipo_date! >= date;
      return {
        kind: 'line',
        name: `${r.company_name}${r.symbol && valid(r.symbol) ? ` (${r.symbol})` : ''}`,
        value: price ? `US$${price.toFixed(2)}` : undefined,
        second: words(`${ahead ? 'Due' : 'Listed'} ${sessionLabel(r.ipo_date)}`, r.exchange, ahead && /unconfirmed|expected|filed/i.test(r.status ?? '') && 'date not confirmed'),
      };
    });
  return { id: 'listings', title: 'New listings', rows, more: { label: 'IPO calendar', href: '/ipos' } };
}

function comingUp(input: MarketInputs, date: string): FullSection {
  const until = addDays(date, 14);
  const items: Array<{ date: string; name: string; from?: string | null }> = [];
  for (const e of input.calendar ?? []) {
    const on = e.event_date.slice(0, 10);
    if (e.importance === 'high' && e.title && on >= date && on <= until) items.push({ date: on, name: e.title, from: e.source_name });
  }
  const followed = new Set((input.companies ?? []).map((r) => r.symbol));
  const reporting = new Map<string, number>();
  // Each result's own stored source. Finnhub's stored name covers two calendars, and these are its earnings one.
  const reportedBy = new Set<string>();
  for (const e of input.earnings ?? []) if (e.date >= date && e.date <= until && followed.has(e.symbol)) {
    reporting.set(e.date, (reporting.get(e.date) ?? 0) + 1);
    if (e.source) reportedBy.add(e.source.startsWith('Finnhub') ? 'Finnhub earnings calendar' : e.source);
  }
  for (const [on, count] of reporting) items.push({ date: on, name: count === 1 ? '1 company Lyra follows reports' : `${count} companies Lyra follows report`, from: [...reportedBy].join(' and ') || null });
  const rba = nextRbaDecision(date);
  if (rba) items.push({ date: rba, name: 'RBA cash rate decision', from: '2:30pm · RBA' });
  for (const [release, name] of [['cpi', 'Australian inflation (CPI)'], ['labourForce', 'Australian jobs (Labour Force)']] as const) {
    const next = nextAbsRelease(release, date);
    if (next) items.push({ date: next, name, from: '11:30am · ABS' });
  }
  return {
    id: 'coming-up',
    title: 'Coming up',
    rows: items
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 12)
      .map((i) => ({ kind: 'line', name: i.name, second: words(sessionLabel(i.date), i.from) })),
    more: { label: 'Full calendar', href: '/calendar' },
  };
}

/** What every reader sees, in the message's order and then what the message leaves out. */
export function marketSections(input: MarketInputs, ms: number, date: string): FullSection[] {
  const find: Find = (symbol) => input.world?.moves.find((m) => m.symbol === symbol);
  return [
    {
      id: 'new',
      title: 'New today',
      rows: articles({ headlines: input.headlines, previous: new Set() }, ms)
        .slice(0, 15)
        .map((a): FullRow => ({ kind: 'story', title: a.text, meta: words(a.source, time(a.at)), url: a.url })),
      more: { label: 'All news', href: '/intelligence' },
    },
    smallCaps(input, ms, find),
    { id: 'large-caps', title: 'Large caps', rows: capRows(input.largeCaps, ms) },
    government(input, ms, date),
    themes(input),
    bigMoves(input, ms),
    australia(find),
    filings(input, ms),
    listings(input, date),
    comingUp(input, date),
  ].filter(shown);
}

const STATUS: Record<string, string> = { strong_setup: 'Strong setup', watchlist_setup: 'Watch setup' };
const isSetup = (status: string | undefined) => Boolean(status && status in STATUS);

/** The two Australian data-centre names, when both closed on the same day. */
function dataCentres(quotes: MarketQuote[]): FullRow[] {
  const pair = ['NXT.AX', 'GMG.AX'].flatMap((symbol) => {
    const q = quotes.find((quote) => quote.symbol === symbol);
    return q?.valid && q.currency === 'AUD' && q.price && q.previousClose && q.sessionDate ? [{ symbol, q, move: 100 * (q.price / q.previousClose - 1), session: q.sessionDate }] : [];
  });
  if (pair.length < 2 || pair[0]!.session !== pair[1]!.session) return [];
  return pair.map(({ symbol, q, move, session }) => ({ kind: 'company', symbol, company: q.name ?? undefined, ...change(move), note: words(sessionLabel(session), q.source === 'Yahoo Finance' ? 'Yahoo Finance' : 'EODHD') }));
}

/** The reader's own names, and the day's setups across every name Lyra scans. */
export function ownSections(input: OwnInputs, date: string): FullSection[] {
  const { days, session } = nameDays(input.scans, input.prior ?? []);
  const all = [...days.values()];
  // The lists the reader did not ask for leave out a small company they do not hold or watch, as the message does.
  const named = mayName([...(input.holdings ?? []), ...(input.watched ?? []).map((w) => w.symbol)]);
  const listed = all.filter((d) => named(d.symbol));
  const names = new Map((input.companies ?? []).map((r) => [r.symbol, r.company_name ?? undefined]));
  const due = new Map((input.earnings ?? []).filter((e) => e.date >= date && e.date <= addDays(date, 14)).map((e) => [e.symbol, e.date]));
  const results = (symbol: string) => due.has(symbol) && `Results ${sessionLabel(due.get(symbol)!)}`;
  const score = (d: NameDay | undefined) =>
    d?.score == null ? '' : d.priorScore !== null && Math.round(d.priorScore) !== Math.round(d.score) ? `Score ${Math.round(d.priorScore)} to ${Math.round(d.score)}` : `Score ${Math.round(d.score)}`;
  const company = (symbol: string, note: string): FullRow => {
    const moved = days.get(symbol)?.change ?? input.world?.moves.find((m) => m.symbol === symbol)?.change1d ?? null;
    return { kind: 'company', symbol, company: names.get(symbol), ...(moved === null ? { value: 'No price', tone: 'flat' as const } : change(moved)), note };
  };
  const own = [...new Set((input.holdings ?? []).filter(valid))];
  /** These scores are the scan's own, as the message's are. Said only where a row shows one. */
  const hourly = (symbols: string[]) => (symbols.some((symbol) => days.get(symbol)?.score != null) ? HOURLY_SCREEN_LINES : []);
  const watched = (input.watched ?? []).filter((w) => valid(w.symbol));
  const gained = (d: NameDay) => (d.score !== null && d.priorScore !== null ? d.score - d.priorScore : 0);
  const strong = listed.filter((d) => d.status === 'strong_setup' && d.priorStatus !== undefined && d.priorStatus !== 'strong_setup').sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const firming = listed.filter((d) => isSetup(d.status) && gained(d) >= 5 && !strong.includes(d)).sort((a, b) => gained(b) - gained(a));
  const fading = listed.filter((d) => isSetup(d.priorStatus) && gained(d) <= -5).sort((a, b) => gained(a) - gained(b));
  const low = listed.filter((d) => isSetup(d.status) && d.low !== null && d.low >= 0 && d.low <= 5).sort((a, b) => a.low! - b.low!);
  const cheap = listed.filter((d) => d.close !== null && d.close > 0 && d.close < 5).sort((a, b) => a.close! - b.close!);
  const moved = listed.flatMap((d) => (d.change === null ? [] : [{ symbol: d.symbol, change: d.change }])).sort((a, b) => a.change - b.change);
  const up = moved.filter((d) => d.change > 0);
  const down = moved.filter((d) => d.change < 0);
  const sections: FullSection[] = [
    {
      id: 'your-names',
      title: 'Your names',
      rows: own.map((symbol) => company(symbol, words(score(days.get(symbol)), days.has(symbol) ? (STATUS[days.get(symbol)!.status] ?? 'No setup') : 'Not in the scan', results(symbol)))),
      foot: hourly(own),
      more: { label: 'Portfolio', href: '/portfolio' },
    },
    {
      id: 'watched',
      title: 'Names you watch',
      rows: watched.map((w) => {
        const d = days.get(w.symbol);
        const level = finite(w.target_price);
        const gap = level !== null && level > 0 && d?.close != null ? 100 * (d.close / level - 1) : null;
        return company(w.symbol, words(gap !== null && `${Math.abs(gap).toFixed(1)}% ${gap >= 0 ? 'above' : 'below'} your level of US$${level!.toFixed(2)}`, score(d), results(w.symbol)));
      }),
      foot: hourly(watched.map((w) => w.symbol)),
      more: { label: 'Watchlist', href: '/watchlist' },
    },
    {
      id: 'setups',
      title: 'Setups at the close',
      rows: [
        ...strong.slice(0, 5).map((d) => company(d.symbol, words('New strong setup', score(d)))),
        ...firming.slice(0, 5).map((d) => company(d.symbol, words('Score rising', score(d)))),
        ...fading.slice(0, 5).map((d) => company(d.symbol, words('Score falling', score(d)))),
      ],
      foot: ['A strong setup is a beaten-down name starting to turn, not a forecast.', ...hourly([...strong, ...firming, ...fading].map((d) => d.symbol))],
      more: { label: 'Every name in the scan', href: '/radar' },
    },
    {
      id: 'near-lows',
      title: 'Setups near their lows',
      rows: low.slice(0, 10).map((d) => company(d.symbol, words(`${d.low!.toFixed(1)}% above its 60-bar low`, d.volume !== null && d.volume > 0 && `volume ${d.volume.toFixed(1)} times its average`))),
    },
    {
      id: 'scanned',
      title: listed.length < all.length ? `${moved.length} of the names Lyra scans` : `The ${moved.length} names Lyra scans`,
      rows:
        moved.length >= 5
          ? [
              { kind: 'line', name: `${up.length} up, ${down.length} down`, ...change(moved[Math.floor(moved.length / 2)]!.change), second: words('Middle move', session && sessionLabel(session)) },
              ...up.slice(-3).reverse().map((d) => company(d.symbol, 'One of the biggest rises')),
              ...down.slice(0, 3).map((d) => company(d.symbol, 'One of the biggest falls')),
            ]
          : [],
    },
    { id: 'under-five', title: 'Under US$5', rows: cheap.slice(0, 15).map((d) => company(d.symbol, words(`US$${d.close!.toFixed(2)}`, session && sessionLabel(session)))) },
    { id: 'data-centres', title: 'ASX data centres', rows: dataCentres(input.asx ?? []) },
  ];
  return sections.filter(shown);
}
