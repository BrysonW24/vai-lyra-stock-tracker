// @vitest-environment jsdom
/**
 * The price card's chart and the News card, as mockups/ticker.html draws them: a line with no axes over the
 * chosen range with 1W / 1M / 3M / 1Y under it, and the news as headline, source and age (Lyra-comms ruling 8).
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TickerPriceChart } from '@/components/tickers/TickerPriceChart';
import { TickerNews } from '@/components/tickers/TickerNews';
import { demoDashboardData } from '@/lib/demo-data';
import type { IntelligenceItem } from '@/lib/intelligence';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }), usePathname: () => '/tickers/NVDA' }));

afterEach(cleanup);

// A close every calendar day through 11 Dec 2026: 100 a year back, rising by one a day.
const points = Array.from({ length: 366 }, (_, i) => ({ date: new Date(Date.UTC(2025, 11, 11 + i)).toISOString().slice(0, 10), value: 100 + i }));
const series = { currency: 'USD', points };

describe('the price card chart', () => {
  it('opens on a month, and each range redraws the line over its own closes', () => {
    render(<TickerPriceChart symbol="NVDA" series={series} />);
    const range = screen.getByRole('radiogroup', { name: 'Price range' });
    expect(within(range).getAllByRole('radio').map((option) => option.textContent)).toEqual(['1W', '1M', '3M', '1Y']);
    expect(within(range).getByRole('radio', { name: '1M' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('NVDA daily closes over a month, from $435.00 to $465.00');
    fireEvent.click(within(range).getByRole('radio', { name: '1Y' }));
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('NVDA daily closes over a year, from $100.00 to $465.00');
    fireEvent.click(within(range).getByRole('radio', { name: '1W' }));
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('NVDA daily closes over a week, from $458.00 to $465.00');
  });

  it('is green over a range that ended up, red over one that ended down, with no axes or labels', () => {
    const { container, unmount } = render(<TickerPriceChart symbol="NVDA" series={series} />);
    expect(container.querySelector('polyline')!.getAttribute('class')).toContain('stroke-positive');
    expect(container.querySelector('text')).toBeNull();
    unmount();
    const falling = { currency: 'USD', points: points.map((point, i) => ({ ...point, value: 500 - i })) };
    const { container: down } = render(<TickerPriceChart symbol="NVDA" series={falling} />);
    expect(down.querySelector('polyline')!.getAttribute('class')).toContain('stroke-negative');
  });

  it('draws the account\'s checked level as a dashed line, and none in another currency', () => {
    const { container, unmount } = render(<TickerPriceChart symbol="NVDA" series={series} accountLevel={450} />);
    expect(container.querySelector('line')!.getAttribute('stroke-dasharray')).toBe('4 4');
    unmount();
    const { container: aud } = render(<TickerPriceChart symbol="NVDA" series={{ ...series, currency: 'AUD' }} accountLevel={450} />);
    expect(aud.querySelector('line')).toBeNull();
  });

  it('says in one line, in the chart\'s place, when the read holds too few closes or no currency to draw', () => {
    const { container, unmount } = render(<TickerPriceChart symbol="NVDA" series={{ currency: 'USD', points: points.slice(0, 1) }} />);
    expect(screen.getByText('Too few closes to draw this range.')).toBeTruthy();
    expect(container.querySelector('svg')).toBeNull();
    // Another range cannot help a read this short, so none is offered.
    expect(screen.queryByRole('radiogroup')).toBeNull();
    unmount();
    render(<TickerPriceChart symbol="NVDA" series={{ currency: '', points }} />);
    expect(screen.getByText('Too few closes to draw this range.')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('says a range that holds under two closes cannot be drawn, and keeps the other ranges to pick', () => {
    // Closes stop a fortnight before the newest one: the week holds just that one close.
    const gap = { currency: 'USD', points: [...points.slice(0, 340), points.at(-1)!] };
    render(<TickerPriceChart symbol="NVDA" series={gap} />);
    const range = screen.getByRole('radiogroup', { name: 'Price range' });
    fireEvent.click(within(range).getByRole('radio', { name: '1W' }));
    expect(screen.getByText('Too few closes to draw this range.')).toBeTruthy();
    fireEvent.click(within(range).getByRole('radio', { name: '3M' }));
    expect(screen.getByRole('img')).toBeTruthy();
  });

  it('names the span when the closes start later than the range, so 3M and 1Y never pass for a year', () => {
    const short = { currency: 'USD', points: points.filter((point) => point.date >= '2026-10-14') };
    render(<TickerPriceChart symbol="NVDA" series={short} />);
    const range = screen.getByRole('radiogroup', { name: 'Price range' });
    expect(screen.queryByText(/^Since /)).toBeNull();
    for (const name of ['3M', '1Y']) {
      fireEvent.click(within(range).getByRole('radio', { name }));
      expect(screen.getByText('Since 14 Oct')).toBeTruthy();
      expect(screen.getByRole('img').getAttribute('aria-label')).toBe('NVDA daily closes since 14 Oct, from $407.00 to $465.00');
    }
  });

  it('draws nothing when the read failed: the page\'s red notice says so', () => {
    const { container } = render(<TickerPriceChart symbol="NVDA" />);
    expect(container.innerHTML).toBe('');
  });
});

const signal = { ...demoDashboardData.signals[0]!, symbol: 'NVDA' };
const story = (id: string, at: string, extra: Partial<IntelligenceItem> = {}): IntelligenceItem => ({
  id,
  tickers: ['NVDA'],
  sourceType: 'news',
  sourceName: 'Reuters',
  sourceDomain: 'reuters.com',
  sourceUrl: `https://www.reuters.com/${id}`,
  category: 'Guidance',
  headline: `Headline ${id}`,
  summary: 'One line.',
  publishedAt: at,
  sentiment: 'neutral',
  relevance: 'high',
  hypeImpact: 'steady',
  ...extra,
});

describe('the News card', () => {
  it('lists the name\'s newest stories, at most two, each with its source and age, and opens Lyra\'s story page', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-14T10:41:00Z'));
    const news = [
      story('a', '2026-12-14T08:41:00Z'),
      story('b', '2026-12-13T10:00:00Z', { sourceName: 'The Verge', sourceUrl: undefined }),
      story('c', '2026-12-12T10:00:00Z'),
      story('d', '2026-12-11T10:00:00Z'),
      story('other', '2026-12-14T09:00:00Z', { tickers: ['AMD'] }),
    ];
    render(<TickerNews signal={signal} news={news} newsSource="live" pageMode="supabase" />);
    vi.useRealTimers();
    const card = screen.getByRole('region', { name: 'News' });
    const rows = within(card).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      'Headline aReuters · 2 hours ago',
      'Headline bThe Verge · 1 day ago',
    ]);
    // In the app, with the render's chevron: the story page has the summary and the link out, and Back returns here.
    const links = rows.map((row) => within(row).getByRole('link'));
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['a', 'b'].map((id) => `/intelligence/${id}?name=NVDA&from=ticker`));
    for (const link of links) expect(link.getAttribute('target')).toBeNull();
  });

  it('opens Lyra\'s own story page whatever address is stored: the row never links to the stored value', () => {
    const news = [
      story('a', '2026-12-14T08:41:00Z', { sourceUrl: 'javascript:alert(1)' }),
      story('b', '2026-12-13T10:00:00Z', { sourceUrl: 'not an address' }),
      story('c', '2026-12-12T10:00:00Z', { sourceUrl: undefined }),
    ];
    // One at a time: the card draws two stories, and each kind of stored address must be met.
    const drawn = news.map((item) => {
      render(<TickerNews signal={{ ...signal, symbol: 'BHP.AX' }} news={[{ ...item, tickers: ['BHP.AX'] }]} newsSource="live" pageMode="supabase" />);
      const links = within(screen.getByRole('region', { name: 'News' })).getAllByRole('link').map((link) => link.getAttribute('href'));
      cleanup();
      return links;
    });
    expect(drawn).toEqual(['a', 'b', 'c'].map((id) => [`/intelligence/${id}?name=BHP.AX&from=ticker`]));
  });

  it('draws the two newest stories, as the render does, whatever order they are stored in', () => {
    const news = [story('old', '2026-12-12T10:00:00Z'), story('newest', '2026-12-14T08:41:00Z'), story('second', '2026-12-13T10:00:00Z')];
    render(<TickerNews signal={signal} news={news} newsSource="live" pageMode="supabase" />);
    const hrefs = within(screen.getByRole('region', { name: 'News' })).getAllByRole('link').map((link) => link.getAttribute('href')?.split('?')[0]);
    expect(hrefs).toEqual(['/intelligence/newest', '/intelligence/second']);
  });

  it('is not drawn when nothing is tagged for the name, or a live page has only sample stories', () => {
    const { container } = render(<TickerNews signal={signal} news={[story('other', '2026-12-14T09:00:00Z', { tickers: ['AMD'] })]} newsSource="live" pageMode="supabase" />);
    expect(container.innerHTML).toBe('');
    const { container: borrowed } = render(<TickerNews signal={signal} news={[story('a', '2026-12-14T08:41:00Z')]} newsSource="sample" pageMode="supabase" />);
    expect(borrowed.innerHTML).toBe('');
  });

  it('marks each sample story on the demo tour', () => {
    render(<TickerNews signal={signal} news={[story('a', '2026-12-14T08:41:00Z')]} newsSource="sample" pageMode="demo" />);
    expect(within(screen.getByRole('region', { name: 'News' })).getByText(/sample/i)).toBeTruthy();
  });

  it('says a failed read failed, in one line, with Try again', () => {
    render(<TickerNews signal={signal} news={[]} newsSource="unavailable" pageMode="supabase" />);
    const card = screen.getByRole('region', { name: 'News' });
    expect(within(card).getByRole('alert').textContent).toContain('News did not load.');
    fireEvent.click(within(card).getByRole('button', { name: 'Try again' }));
    expect(refresh).toHaveBeenCalled();
  });
});
