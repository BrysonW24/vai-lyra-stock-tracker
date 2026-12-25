import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// Draws what the row hands to next/link, so the row's own prefetch setting can be read below.
vi.mock('next/link', () => ({
  default: ({ href, prefetch, children }: { href: string; prefetch?: boolean; children?: ReactNode }) =>
    createElement('a', { href, 'data-prefetch': String(prefetch) }, children),
}));
import { ListRow } from '@/components/phone/ListRow';
import { Action, EmptyState, HeadlineRow, Notice, PlainRow, SourceLine, TextAction } from '@/components/ScreenKit';
import { NextSteps, StatusCard } from '@/components/ScreenKitCards';
import { MarketTiles, ThemeMap } from '@/components/ScreenKitCharts';
import { BackRow, ChipLinks, LinkChips, PageHeader, StepHeader } from '@/components/ScreenKitForms';

/**
 * A prefetched link sends its ticker in a web address before anyone chooses it. Links in lists built
 * from the reader's own book or watchlist are not prefetched; links everyone sees may be.
 */
const OWN: Record<string, number> = {
  // The who row opens More about the name on show, and Back on that screen returns to it: neither prefetches.
  // More about also draws the names Lyra scores now as link chips, for a name it does not score.
  'app/tickers/[symbol]/more/page.tsx': 2,
  // Back on the full list of events returns to the name it is about.
  'app/tickers/[symbol]/events/page.tsx': 1,
  // A story opened from the ticker page goes back to that name.
  'app/intelligence/[story]/page.tsx': 1,
  'components/TickerDetail.tsx': 1,
  // The same who row for a name with no score, and the names Lyra scores now.
  'components/TickerNotScanned.tsx': 2,
  'components/DailyBriefCard.tsx': 1,
  // The scanned companies a material touches. The scan list is the reader's to choose, so they can be their own names.
  'components/CommoditiesCard.tsx': 1,
  // Lists the reader's own names first, under Your book: an item's logo, and the opened item's other names.
  'components/briefing/BriefingView.tsx': 2,
  'components/GoalCockpit.tsx': 2,
  'components/HoldingsMomentumBoard.tsx': 1,
  'components/NextBestActions.tsx': 1,
  // A sector's names, and the ones with no company value: the scan list again, so they can be the reader's own.
  'components/market/SectorMap.tsx': 1,
  'components/market/UnsizedNames.tsx': 1,
  // The scan list is the reader's to choose (Settings), so the names it ranks can be their own.
  'components/PrimeSetupsBoard.tsx': 1,
  'components/SignalDrawer.tsx': 2,
  // Has Portfolio and Watchlist filters, so the same link also lists the reader's own names.
  'components/SignalTable.tsx': 1,
  'components/WatchlistTriggerBoard.tsx': 1,
  'components/charts/ChartsView.tsx': 1,
  // A finding is about a name Lyra scans, which can be the reader's own.
  'components/findings/InvestigationDrawerStack.tsx': 1,
  // Open on a holding's own page.
  'components/portfolio/HoldingPage.tsx': 1,
  // Two rows, and Open on an opened holding.
  'components/portfolio/PortfolioView.tsx': 3,
  // Open on a name opened from the radar.
  'components/radar/WhyItScored.tsx': 1,
  // Every name in the scan, as a row under its dot and in the list.
  'components/radar/ScanDots.tsx': 1,
  // The row, and its Open.
  'components/research/ResearchQueueView.tsx': 2,
  // Rank and list the reader's own holdings and watchlist names on Home.
  'components/simple/SimpleCheckNext.tsx': 1,
  // Your holdings in depth: the reader's own book.
  'components/simple/SimpleHoldings.tsx': 1,
  'components/simple/SimpleNearLevels.tsx': 1,
  'components/simple/SimpleSetups.tsx': 1,
  'components/simple/SimpleSignals.tsx': 1,
  'components/simple/SimpleWatching.tsx': 1,
  // The Full read lists the reader's own holdings and watchlist names when they are signed in.
  'components/updates/FullReadView.tsx': 1,
  // Two rows, and Open on an opened name.
  'components/watchlist/WatchTriggers.tsx': 3,
  // The one idea on the goal card and the page that explains the goal: names picked for this reader.
  'components/goal/GoalNextIdea.tsx': 2,
  'components/goal/GoalWhy.tsx': 1,
  // The tickers the reader chose to scan.
  'components/settings/ScanSettings.tsx': 1,
  // Try again on the news card of the name on show.
  'components/tickers/NewsAgainstUsual.tsx': 1,
  // Updates as one read: the one setup, and the reader's own names.
  'components/updates/OneRead.tsx': 1,
  'components/updates/YourNames.tsx': 1,
};

/** The same list for everyone, so a prefetch says nothing about the reader. */
const PUBLIC: Record<string, number> = {
  // Open on a listing, a rising name and a small company: the same lists for everyone.
  'app/ipos/[symbol]/page.tsx': 1,
  'components/emerging-winner/EmergingWinnerView.tsx': 1,
  'components/smallcaps/SmallCapName.tsx': 1,
  // Open on a name big investors hold, from their public filings.
  'components/SmartMoneyCard.tsx': 1,
  'components/FullSetupLink.tsx': 1,
  // The wire's rows are the universe's score changes and the news, the same for everyone.
  'components/LiveWire.tsx': 1,
  // The chain's companies are written research, the same for everyone.
  'components/supply-chain/SupplyChainGraph.tsx': 1,
  // Open on a company inside a theme: the same written research.
  'components/themes/ThemeDossier.tsx': 1,
  'components/calendar/CalendarEventDrawer.tsx': 1,
  'components/education/EducationHub.tsx': 1,
  'components/models/lab/ResultsView.tsx': 1,
  'components/strategy/StrategyLab.tsx': 2,
  // The gallery's example link chips, the same for everyone.
  'components/visual/VisualShowcase.tsx': 1,
};

const src = join(process.cwd(), 'src');

/**
 * The opening tag of every <Link>, braces respected so an arrow function does not end it early.
 * <ListRow>, <LinkChips> and <ChipLinks> count too: each draws its addresses as <Link prefetch={false}>
 * (checked on the rendered links below), so none prefetches. <PageHeader> counts when its back goes to a
 * ticker page: a new one goes red in "are each listed" until its file is listed, and where the list is
 * the reader's own it needs backPrefetch={false}. <Action> and <TextAction> count when they go to a ticker
 * page: each turns prefetch off for one itself (checked below), so only one that turns it back on fails.
 */
function linkTags(source: string): string[] {
  return [...source.matchAll(/<(?:Link|ListRow|TickerRow|LinkChips|ChipLinks|PageHeader|Action|TextAction)\b/g)].map(({ index }) => {
    let depth = 0;
    let end = index;
    for (; end < source.length; end++) {
      if (source[end] === '{') depth++;
      else if (source[end] === '}') depth--;
      else if (source[end] === '>' && depth === 0) break;
    }
    return source.slice(index, end);
  });
}

const isAction = (tag: string) => /^<(Text)?Action\b/.test(tag);

/** A tag that sends nothing ahead of a tap: a row, chips or a button that turn prefetch off themselves, or prefetch={false} set here. */
const drawsNoPrefetch = (tag: string) =>
  isAction(tag) ? !/\sprefetch(?!=\{false\})\b/.test(tag) :
  tag.startsWith('<ListRow') || tag.startsWith('<LinkChips') || tag.startsWith('<ChipLinks') || (tag.startsWith('<PageHeader') ? tag.includes('backPrefetch={false}') : tag.includes('prefetch={false}'));

// Action links take their address from the book (lib/next-best-actions, lib/portfolio-actions).
// A button counts by where it goes, not by another prop that names the ticker pages.
const goesToTicker = (tag: string) => (isAction(tag) ? /\shref=[{"][^}]*\/tickers\//.test(tag) : tag.includes('/tickers/'));
const toTicker = (tag: string) => goesToTicker(tag) || /href=\{a\.(cta\.)?href\}/.test(tag);

const found = (readdirSync(src, { recursive: true }) as string[])
  .filter((file) => file.endsWith('.tsx') && !file.includes('__tests__'))
  .map((file) => ({ file: file.replace(/\\/g, '/'), tags: linkTags(readFileSync(join(src, file), 'utf8')).filter(toTicker) }))
  .filter((entry) => entry.tags.length > 0);

describe('a <ListRow> with an address', () => {
  // The list below lets any <ListRow> through without its own prefetch={false}, on the strength of
  // this: the row draws its link with prefetch off. If the row ever stops, this goes red.
  it('draws its link with prefetch off', () => {
    const html = renderToStaticMarkup(createElement(ListRow, { href: '/tickers/NVDA', title: 'NVDA' }));
    expect(html).toContain('href="/tickers/NVDA"');
    expect(html).toContain('data-prefetch="false"');
    expect(html).not.toMatch(/data-prefetch="(true|undefined)"/);
  });
});

describe('<LinkChips>', () => {
  // The list below lets any <LinkChips> through without its own prefetch={false}, on the strength of
  // this: the chips draw their links with prefetch off. If they ever stop, this goes red.
  it('draws every chip with prefetch off', () => {
    const html = renderToStaticMarkup(createElement(LinkChips, { label: 'Names', items: [{ label: 'NVDA', href: '/tickers/NVDA' }, { label: 'AMD', href: '/tickers/AMD' }] }));
    expect(html).toContain('href="/tickers/NVDA"');
    expect(html.match(/data-prefetch="false"/g)).toHaveLength(2);
    expect(html).not.toMatch(/data-prefetch="(true|undefined)"/);
  });
});

describe('<ChipLinks>', () => {
  it('draws its chips with prefetch off, as LinkChips does', () => {
    const html = renderToStaticMarkup(createElement(ChipLinks, { title: 'Names', items: [{ label: 'NVDA', href: '/tickers/NVDA' }] }));
    expect(html).toContain('href="/tickers/NVDA"');
    expect(html).toContain('data-prefetch="false"');
  });
});

describe.each([
  ['Action', (href: string, prefetch?: boolean) => {
    const props = { href, prefetch, children: 'Open' };
    return createElement(Action, props);
  }],
  ['TextAction', (href: string, prefetch?: boolean) => createElement(TextAction, { href, prefetch, label: 'Open' })],
])('<%s>', (_name, draw) => {
  // The list below lets a button to a ticker page through without its own prefetch={false}, on the
  // strength of this. If the button ever stops, this goes red.
  it('draws a link to a ticker page with prefetch off', () => {
    expect(renderToStaticMarkup(draw('/tickers/NVDA'))).toContain('data-prefetch="false"');
    expect(renderToStaticMarkup(draw('/tickers/NVDA/more?view=setup'))).toContain('data-prefetch="false"');
  });

  it("keeps next/link's own default for any other page, unless told", () => {
    expect(renderToStaticMarkup(draw('/portfolio'))).toContain('data-prefetch="undefined"');
    expect(renderToStaticMarkup(draw('/portfolio', false))).toContain('data-prefetch="false"');
    expect(renderToStaticMarkup(draw('/tickers/NVDA', true))).toContain('data-prefetch="true"');
  });
});

describe.each([
  ['PlainRow', (href: string) => createElement(PlainRow, { name: 'More about NWR', href })],
  ['HeadlineRow', (href: string) => createElement(HeadlineRow, { title: 'Northwind wins a contract', href })],
  ['Notice', (href: string) => createElement(Notice, { headline: 'Example notice.', link: { label: 'Open', href } })],
  ['EmptyState', (href: string) => createElement(EmptyState, { line: 'Nothing here yet', link: { label: 'Open', href } })],
  ['SourceLine', (href: string) => createElement(SourceLine, { source: 'Example source', href })],
  ['BackRow', (href: string) => createElement(BackRow, { label: 'NWR', href })],
  ['StepHeader', (href: string) => createElement(StepHeader, { step: 2, of: 3, backHref: href })],
  ['StatusCard', (href: string) => createElement(StatusCard, { icon: null, title: 'Example card', line: 'Example line', link: { label: 'Manage', href } })],
  ['NextSteps', (href: string) => createElement(NextSteps, { steps: [{ kind: 'go', label: 'Open', href }] })],
  ['MarketTiles', (href: string) => createElement(MarketTiles, { label: 'Markets', tiles: [{ name: 'Example market', move: '+1.0%', tone: 'up', href }] })],
  ['ThemeMap', (href: string) => createElement(ThemeMap, { label: 'Themes', blocks: [{ name: 'Example theme', weight: 1, move: 1, text: '+1.0%', href }] })],
])('a kit <%s> with an address', (_name, draw) => {
  // Every kit link that takes an address waits for the tap on a ticker page, as Action does: a screen
  // that hands one a ticker address cannot send the name ahead by forgetting a prop.
  it('draws a link to a ticker page with prefetch off', () => {
    const html = renderToStaticMarkup(draw('/tickers/NVDA'));
    expect(html).toContain('href="/tickers/NVDA"');
    expect(html).toContain('data-prefetch="false"');
    expect(html).not.toMatch(/data-prefetch="(true|undefined)"/);
  });

  it("keeps next/link's own default for any other page", () => {
    const html = renderToStaticMarkup(draw('/portfolio'));
    expect(html).toContain('href="/portfolio"');
    expect(html).toContain('data-prefetch="undefined"');
  });
});

describe("PageHeader's back link", () => {
  // More about's Back returns to the ticker page (listed under OWN above), so it passes
  // backPrefetch={false}. If PageHeader ever stops handing that to the link, this goes red.
  it('draws with prefetch off when backPrefetch is false', () => {
    const html = renderToStaticMarkup(createElement(PageHeader, { title: 'More about NVDA', backHref: '/tickers/NVDA', backPrefetch: false }));
    expect(html).toContain('href="/tickers/NVDA"');
    expect(html).toContain('data-prefetch="false"');
    expect(html).not.toMatch(/data-prefetch="(true|undefined)"/);
  });

  it("keeps next/link's own default without it", () => {
    const html = renderToStaticMarkup(createElement(PageHeader, { title: 'Settings', backHref: '/account' }));
    expect(html).toContain('data-prefetch="undefined"');
  });
});

describe('links to ticker pages', () => {
  it('are each listed as the reader\'s own or public', () => {
    expect(Object.fromEntries(found.map((entry) => [entry.file, entry.tags.length]))).toEqual({ ...OWN, ...PUBLIC });
  });

  it.each(Object.keys(OWN))('%s does not prefetch them', (file) => {
    const tags = found.find((entry) => entry.file === file)?.tags ?? [];
    expect(tags.filter((tag) => !drawsNoPrefetch(tag))).toEqual([]);
    expect(tags.length).toBeGreaterThan(0);
  });
});
