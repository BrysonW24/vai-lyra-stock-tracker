// @vitest-environment jsdom
/**
 * "Government money and themes" on Home (home-widgets-markets.html): one card, three rows, each opening its
 * own page, in the render's words. The awards, the backing notes and the theme scores are on those pages.
 */
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleGovernment, leadWords } from '@/components/simple/SimpleGovernment';
import { AllWidgets, type SimpleHomeProps } from './home-widgets';
import { demoDashboardData } from '@/lib/demo-data';

vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const feed = (count: number, source = 'live') =>
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true, source, awards: Array.from({ length: count }, (_, i) => ({ id: `usa-${i}` })) }) }));
const card = () => screen.getByRole('heading', { name: 'Government money and themes' }).closest('section') as HTMLElement;
const rows = () => within(card()).getAllByRole('listitem').map((row) => [row.querySelector('a')?.getAttribute('href'), row.textContent]);

describe('Government money and themes', () => {
  it('is three rows in the drawn order, each with one line and its own page', async () => {
    feed(16);
    render(<SimpleGovernment backed={18} leaders={['Power Grid']} />);
    await screen.findByText('16 awards on record · USAspending');
    expect(rows()).toEqual([
      ['/awards', 'Where government money went16 awards on record · USAspending'],
      ['/small-caps', 'Small companies with backing18 names in Lyra\'s June 2026 research'],
      ['/themes', 'Themes running nowPower Grid leads in Lyra\'s June 2026 research'],
    ]);
    for (const link of within(card()).getAllByRole('listitem').map((row) => row.querySelector('a')!)) expect(link.className).toContain('min-h-[52px]');
    expect(within(card()).getByRole('link', { name: 'All awards' }).className).toContain('min-h-11');
  });

  it('never says how many came this week: the feed keeps the largest contracts of two years, not the newest', async () => {
    feed(1);
    render(<SimpleGovernment backed={1} leaders={['Power Grid']} />);
    await screen.findByText('1 award on record · USAspending');
    expect(screen.getByText("1 name in Lyra's June 2026 research")).toBeTruthy();
    expect(card().textContent).not.toMatch(/this week/);
  });

  it.each([[4, 'At least 4 awards on record · USAspending'], [1, 'At least 1 award on record · USAspending'], [0, 'Not every company read yet']])('a part of the answer is neither the count nor a "none" (%i awards)', async (count, words) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true, readStatus: 'partial', source: count ? 'live' : 'none', awards: Array.from({ length: count }, (_, i) => ({ id: `usa-${i}` })) }) }));
    render(<SimpleGovernment backed={0} leaders={[]} />);
    expect(await screen.findByText(words)).toBeTruthy();
    expect(screen.queryByText('Nothing new this week')).toBeNull();
    expect(screen.queryByText('No award records available')).toBeNull();
  });

  it('names both themes when two share the top score, and never picks one', () => {
    expect(leadWords(['Power Grid', 'Semiconductors'])).toBe('Power Grid and Semiconductors lead');
    expect(leadWords(['A', 'B', 'C'])).toBe('3 themes lead together');
    expect(leadWords([])).toBe('No themes on file');
  });

  it('gives an awards read eight seconds, then says it did not load, never that there are none', async () => {
    vi.useFakeTimers();
    const request = vi.fn((_url: string, _options: RequestInit) => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', request);
    render(<SimpleGovernment backed={18} leaders={['Power Grid']} />);
    expect(screen.getByText('Checking USAspending')).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(8_000));
    expect(request.mock.calls[0][1].signal?.aborted).toBe(true);
    expect(screen.getByText('Awards did not load')).toBeTruthy();
    expect(screen.queryByText('No award records available')).toBeNull();
    // The other two rows do not wait on it.
    expect(screen.getByText("18 names in Lyra's June 2026 research")).toBeTruthy();
    expect(screen.getByText("Power Grid leads in Lyra's June 2026 research")).toBeTruthy();
  });

  it('refuses an answer that is not a live read, so an example award is never counted', async () => {
    feed(12, 'mixed');
    render(<SimpleGovernment backed={18} leaders={['Power Grid']} />);
    expect(await screen.findByText('Awards did not load')).toBeTruthy();
    expect(card().textContent).not.toContain('12');
  });

  it('says a row has nothing, and with nothing in any of them is the header and one line', async () => {
    feed(0, 'none');
    const view = render(<SimpleGovernment backed={0} leaders={['Power Grid']} />);
    expect(await screen.findByText('No award records available')).toBeTruthy();
    expect(screen.getByText('None in the research')).toBeTruthy();
    view.rerender(<SimpleGovernment backed={0} leaders={[]} />);
    expect(screen.getByText('Nothing new this week')).toBeTruthy();
    expect(within(card()).queryAllByRole('listitem')).toHaveLength(0);
  });

  it('is one Home widget, with no text under 12px', () => {
    feed(16);
    const props: SimpleHomeProps = {
      data: { ...demoDashboardData, mode: 'solo', portfolio: [], watchlist: [] },
      governmentBacked: 18,
      leadingThemes: ['Power Grid', 'Semiconductors'],
      setupStatus: { signedIn: false, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false },
    };
    render(<AllWidgets {...props} />);
    const widget = document.querySelector('[data-widget="government"]') as HTMLElement;
    expect(widget.textContent).toContain('Power Grid and Semiconductors lead');
    expect(widget.innerHTML).not.toMatch(/text-\[(?:[0-9]|1[01])(?:\.\d+)?px\]/);
    for (const old of ['awards', 'gov-caps', 'themes']) expect(document.querySelector(`[data-widget="${old}"]`)).toBeNull();
  });
});
