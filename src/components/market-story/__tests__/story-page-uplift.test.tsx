// @vitest-environment jsdom
/**
 * /story as market-story.html draws it: one card per part, one row per fact with "source · read time"
 * as its second line, the whole row a link, and "Explain these facts" after the facts.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarketStoryCard } from '@/components/market-story/MarketStoryCard';
import type { StorySnapshot } from '@/lib/market-story/build-facts';
import { figuresSession } from '@/lib/market-story/figure-day';
import { sessionLine } from '@/lib/market-story/load';
import type { StoryPayload } from '@/lib/market-story/load';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const base: StoryPayload = {
  now: '2026-12-10T23:30:00Z',
  mode: 'supabase',
  snapshot: { capturedAt: '2026-12-10T21:05:00Z', source: 'live', regime: 'risk_on', sp500ChangePct: 1.2, nasdaqChangePct: 1.8, dowChangePct: 0.6, vixPrice: 14, vixChangePct: -3, oilChangePct: null, yield10yChangePct: null, goldChangePct: null },
  signals: [],
  held: [],
  watched: [],
  catalysts: [],
  headlines: [{ headline: 'Fed held rates', source: 'Reuters', url: 'https://example.com/fed', at: '2026-12-10T20:00:00Z' }],
  official: [],
  crossovers: [],
  previousCloseAt: '2026-12-09T21:00:00.000Z',
};

const serve = (payload: StoryPayload) => vi.stubGlobal('fetch', vi.fn(async () => Response.json(payload)));

describe('the /story page', () => {
  it('draws each part as its own card, each fact as one row that links to its source', async () => {
    serve(base);
    render(<MarketStoryCard full />);
    const moved = await screen.findByRole('region', { name: 'What moved' });
    const row = [...moved.querySelectorAll('a')].find((a) => a.textContent?.includes('S&P 500'));
    expect(row?.getAttribute('href')).toBe('/economy');
    // The second line names the source and when it was read; no separate "Source:" label.
    expect(row?.textContent).toMatch(/Lyra market snapshot · Read \w{3}, \d+ \w{3}/);
    expect(moved.textContent).not.toContain('Source:');
    for (const name of ['What moved', 'Where sources agree', 'Your names', 'What is next']) expect(screen.getByRole('region', { name })).toBeTruthy();
  });

  it('puts "Explain these facts" after the facts, with the one line about what is not sent', async () => {
    serve(base);
    const { container } = render(<MarketStoryCard full />);
    const button = await screen.findByRole('button', { name: 'Explain these facts' });
    const lastCard = screen.getByRole('region', { name: 'What is next' });
    expect(lastCard.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.textContent).toContain('Your holdings and watchlist are not sent to the model.');
    expect(container.textContent).toMatch(/Every line is a stored fact with its source/);
  });

  it('on a thin day says so first and still shows what there is', async () => {
    serve({ ...base, snapshot: null, headlines: [] } as unknown as StoryPayload);
    render(<MarketStoryCard full />);
    expect(await screen.findByText('Not enough is stored yet to tell the day.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Explain these facts' })).toBeNull();
  });
});

describe('the session line under the title', () => {
  const read = (over: Partial<StorySnapshot>): string | null => {
    const session = figuresSession({ ...base.snapshot!, ...over });
    return session && sessionLine(session);
  };
  const day = (date: string) => ({ sp500: date, nasdaq: date, dow: date });

  it("names the figures' own session and says when it has closed, however old the snapshot is", () => {
    expect(read({ days: day('2026-12-16'), movingAt: {} })).toBe('Wed 16 Dec, at the US close');
    const at = '2026-12-16T17:00:00Z';
    expect(read({ days: day('2026-12-16'), movingAt: { sp500: at, nasdaq: at, dow: at } })).toBe('Wed 16 Dec, US session open');
  });

  it('gives the day alone when the snapshot does not say whether it had closed', () => {
    expect(read({ days: day('2026-12-16') })).toBe('Wed 16 Dec');
  });

  it('claims no session for figures from different days, with no day, or that are samples', () => {
    expect(read({ days: { ...day('2026-12-16'), dow: '2026-12-15' }, movingAt: {} })).toBeNull();
    expect(read({})).toBeNull();
    expect(read({ days: day('2026-12-16'), movingAt: {}, source: 'sample' })).toBeNull();
  });
});
