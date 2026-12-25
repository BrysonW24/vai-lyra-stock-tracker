// @vitest-environment jsdom
/**
 * The price card's chart as mockups/ticker.html draws it (a line with no axes over the chosen range with
 * 1W / 1M / 3M / 1Y under it), and In the news as mockups/ticker-v3.html draws it: headline, outlet and New York time.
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
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('NVDA daily closes over a month, from US$435.00 to US$465.00');
    fireEvent.click(within(range).getByRole('radio', { name: '1Y' }));
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('NVDA daily closes over a year, from US$100.00 to US$465.00');
    fireEvent.click(within(range).getByRole('radio', { name: '1W' }));
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('NVDA daily closes over a week, from US$458.00 to US$465.00');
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
      expect(screen.getByRole('img').getAttribute('aria-label')).toBe('NVDA daily closes since 14 Oct, from US$407.00 to US$465.00');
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

describe('the In the news card', () => {
  it('lists the name\'s three newest stories, each with its outlet and New York time, and opens each at the outlet', () => {
    const news = [
      story('a', '2026-12-23T19:20:00Z'),
      story('b', '2026-12-23T16:05:00Z', { sourceName: 'The Verge', sourceUrl: 'https://www.theverge.com/b' }),
      story('c', '2026-12-23T14:30:00Z'),
      story('d', '2026-12-11T10:00:00Z'),
      story('other', '2026-12-23T20:00:00Z', { tickers: ['AMD'] }),
    ];
    render(<TickerNews signal={signal} news={news} newsSource="live" pageMode="supabase" />);
    const card = screen.getByRole('region', { name: 'In the news' });
    const rows = within(card).getAllByRole('listitem');
    // 19:20 UTC on 23 Dec is 2:20pm in New York, whatever zone the machine is in.
    expect(rows.map((row) => row.textContent)).toEqual([
      'Headline aReuters · 23 Dec, 2:20pm',
      'Headline bThe Verge · 23 Dec, 11:05am',
      'Headline cReuters · 23 Dec, 9:30am',
    ]);
    const links = rows.map((row) => within(row).getByRole('link'));
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['https://www.reuters.com/a', 'https://www.theverge.com/b', 'https://www.reuters.com/c']);
    // Leaving Lyra: a new tab, and the outlet is not told where the reader came from.
    for (const link of links) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    }
  });

  it('gives the day in New York, not the day in UTC', () => {
    // 03:30 UTC on 24 Dec is still 10:30pm on 23 Dec in New York.
    render(<TickerNews signal={signal} news={[story('late', '2026-12-24T03:30:00Z')]} newsSource="live" pageMode="supabase" />);
    expect(screen.getByRole('listitem').textContent).toBe('Headline lateReuters · 23 Dec, 10:30pm');
    cleanup();
    // In July New York is four hours behind UTC, not five.
    render(<TickerNews signal={signal} news={[story('summer', '2026-07-01T13:30:00Z')]} newsSource="live" pageMode="supabase" />);
    expect(screen.getByRole('listitem').textContent).toBe('Headline summerReuters · 1 Jul, 9:30am');
  });

  it('never links to a stored value that is not a web address: that story opens Lyra\'s own story page', () => {
    const news = [
      story('a', '2026-12-14T08:41:00Z', { sourceUrl: 'javascript:alert(1)' }),
      story('b', '2026-12-13T10:00:00Z', { sourceUrl: 'not an address' }),
      story('c', '2026-12-12T10:00:00Z', { sourceUrl: undefined }),
    ];
    // One at a time, so each kind of stored address is met.
    const drawn = news.map((item) => {
      render(<TickerNews signal={{ ...signal, symbol: 'BHP.AX' }} news={[{ ...item, tickers: ['BHP.AX'] }]} newsSource="live" pageMode="supabase" />);
      const links = within(screen.getByRole('region', { name: 'In the news' })).getAllByRole('link').map((link) => [link.getAttribute('href'), link.getAttribute('target')]);
      cleanup();
      return links;
    });
    expect(drawn).toEqual(['a', 'b', 'c'].map((id) => [[`/intelligence/${id}?name=BHP.AX&from=ticker`, null]]));
  });

  it('draws the three newest stories, as the render does, whatever order they are stored in', () => {
    const news = [story('old', '2026-12-12T10:00:00Z'), story('newest', '2026-12-14T08:41:00Z'), story('oldest', '2026-12-10T10:00:00Z'), story('second', '2026-12-13T10:00:00Z')];
    render(<TickerNews signal={signal} news={news} newsSource="live" pageMode="supabase" />);
    const hrefs = within(screen.getByRole('region', { name: 'In the news' })).getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual(['newest', 'second', 'old'].map((id) => `https://www.reuters.com/${id}`));
  });

  it('leaves the time out, and keeps the outlet, for a story whose time cannot be read', () => {
    render(<TickerNews signal={signal} news={[story('a', 'not a time')]} newsSource="live" pageMode="supabase" />);
    expect(screen.getByRole('listitem').textContent).toBe('Headline aReuters');
  });

  it('is not drawn when nothing is tagged for the name, or a live page has only sample stories', () => {
    const { container } = render(<TickerNews signal={signal} news={[story('other', '2026-12-14T09:00:00Z', { tickers: ['AMD'] })]} newsSource="live" pageMode="supabase" />);
    expect(container.innerHTML).toBe('');
    const { container: borrowed } = render(<TickerNews signal={signal} news={[story('a', '2026-12-14T08:41:00Z')]} newsSource="sample" pageMode="supabase" />);
    expect(borrowed.innerHTML).toBe('');
  });

  it('says it found no story it was sure of, with the days read, once its news has been read', () => {
    // 23:40 UTC on 25 Dec is 6:40pm in New York.
    render(<TickerNews signal={signal} news={[story('other', '2026-12-14T09:00:00Z', { tickers: ['AMD'] })]} newsSource="live" newsReadAt="2026-12-25T23:40:00Z" pageMode="supabase" />);
    expect(screen.getByRole('listitem').textContent).toBe(`Lyra found no story it could be sure is about ${signal.symbol} in the 7 days to 25 Dec, 6:40pm, New York time.`);
    cleanup();
    // "Snap" alone is never taken as the company, so a page may not say that no story named it.
    render(<TickerNews signal={{ ...signal, symbol: 'SNAP' }} news={[story('Snap Shares Slide 12%', '2026-12-25T09:00:00Z', { tickers: [] })]} newsSource="live" newsReadAt="2026-12-25T23:40:00Z" pageMode="supabase" />);
    expect(screen.getByRole('listitem').textContent).toContain('no story it could be sure is about SNAP');
    cleanup();
    // A read time that cannot be read gives no days to name, so nothing is claimed.
    const { container } = render(<TickerNews signal={signal} news={[]} newsSource="live" newsReadAt="not a time" pageMode="supabase" />);
    expect(container.innerHTML).toBe('');
  });

  it('marks each sample story on the demo tour', () => {
    render(<TickerNews signal={signal} news={[story('a', '2026-12-14T08:41:00Z')]} newsSource="sample" pageMode="demo" />);
    expect(within(screen.getByRole('region', { name: 'In the news' })).getByText(/sample/i)).toBeTruthy();
  });

  it('says a failed read failed, in one line, with Try again', () => {
    render(<TickerNews signal={signal} news={[]} newsSource="unavailable" pageMode="supabase" />);
    const card = screen.getByRole('region', { name: 'In the news' });
    expect(within(card).getByRole('alert').textContent).toContain('News did not load.');
    fireEvent.click(within(card).getByRole('button', { name: 'Try again' }));
    expect(refresh).toHaveBeenCalled();
  });
});
