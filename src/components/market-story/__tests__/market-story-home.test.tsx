// @vitest-environment jsdom
/** "Today's market story" on Home (home-widgets-markets.html): two sourced lines, the arrow to /story, honest states. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarketStoryCard, STORY_LINES_ON_HOME } from '@/components/market-story/MarketStoryCard';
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
  headlines: [],
  official: [],
  crossovers: [],
  previousCloseAt: '2026-12-09T21:00:00.000Z',
};

/** Enough to tell the day: the market moved, and a held name has its own news. */
const enough: StoryPayload = {
  ...base,
  held: ['NVDA'],
  headlines: [{ headline: 'NVIDIA raises guidance', source: 'Reuters', url: 'https://example.com/nvda', at: '2026-12-10T14:00:00Z' }],
  signals: [{ symbol: 'NVDA', companyName: 'NVIDIA', score: 70, scoreDelta: 2, status: 'strong_setup', priceChange1d: 4.2, lastUpdated: '2026-12-10T21:00:00Z', dataSource: 'live' }],
};

function serve(...payloads: Array<StoryPayload | 'fail'>) {
  const fetchMock = vi.fn(async () => {
    const next = payloads.length > 1 ? payloads.shift() : payloads[0];
    return next === 'fail' ? new Response('no', { status: 500 }) : Response.json(next);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe("Today's market story on Home", () => {
  it('shows the first two sourced lines, each with its source and read time, and the arrow to the full story', async () => {
    serve(enough);
    const { container } = render(<MarketStoryCard />);
    await screen.findByText(/S&P 500/);
    expect(screen.getByRole('heading', { name: "Today's market story" })).toBeTruthy();
    const rows = container.querySelectorAll('li');
    expect(rows.length).toBe(STORY_LINES_ON_HOME);
    for (const row of rows) expect(row.textContent).toMatch(/Read \w{3}, \d+ \w{3}/);
    expect(screen.getByText(/^Read \w{3} \d+ \w{3}$/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open the full story' }).getAttribute('href')).toBe('/story');
    // The beats, empty-beat notes and the explanation live on /story.
    expect(container.textContent).not.toContain('No company events read yet.');
    expect(screen.queryByRole('button', { name: 'Explain these facts' })).toBeNull();
  });

  it('with not enough stored, says so and tells nothing as a story', async () => {
    serve(base);
    const { container } = render(<MarketStoryCard />);
    expect(await screen.findByText('Not enough stored yet to tell the day')).toBeTruthy();
    expect(container.querySelectorAll('li')).toHaveLength(0);
    expect(screen.getByRole('link', { name: 'Open the full story' }).getAttribute('href')).toBe('/story');
  });

  it('keeps a gap in what was read in sight', async () => {
    // The day's news could not be read: the lines shown are not the whole day, and the card says so.
    serve({ ...enough, newsNotes: [{ kind: 'all' }] });
    const { container } = render(<MarketStoryCard />);
    await screen.findByText(/S&P 500/);
    expect(container.textContent).toContain('News could not be read just now.');
  });

  it('when the story cannot be read, says so, shows no sentence, and tries again on a tap', async () => {
    const fetchMock = serve('fail', enough);
    const { container } = render(<MarketStoryCard />);
    expect(await screen.findByText('The story could not be read just now')).toBeTruthy();
    expect(container.textContent).not.toContain('S&P 500');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText(/S&P 500/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull());
  });

  it('keeps every link at 44px and no text under 12px', async () => {
    serve(enough);
    const { container } = render(<MarketStoryCard />);
    await screen.findByText(/S&P 500/);
    for (const a of container.querySelectorAll('li a')) expect(a.className).toContain('min-h-[44px]');
    expect(container.innerHTML).not.toMatch(/text-\[(8|9|10|11)px\]/);
  });
});
