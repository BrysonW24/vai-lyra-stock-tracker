// @vitest-environment jsdom
/** The market story on /story: sourced lines, links back, the reader's own time, honest gaps (row 527). Home's card: market-story-home.test.tsx. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarketStoryCard } from '@/components/market-story/MarketStoryCard';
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

function serve(payload: StoryPayload | 'fail') {
  vi.stubGlobal('fetch', vi.fn(async () => (payload === 'fail' ? new Response('no', { status: 500 }) : Response.json(payload))));
}

describe('MarketStoryCard', () => {
  it('shows a stored line with its source as a link and the time it was read', async () => {
    serve(base);
    const { container } = render(<MarketStoryCard full />);
    expect(await screen.findByText(/S&P 500/)).toBeTruthy();
    const links = screen.getAllByRole('link', { name: /Lyra market snapshot/ });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link.getAttribute('href')).toBe('/economy');
    expect(container.textContent).toMatch(/Read \w{3}, \d+ \w{3}/);
    expect(container.textContent).toMatch(/times in \S+/);
  });

  it('never gives a coming event\'s own date, or an article\'s publishing time, as when Lyra read it', async () => {
    const event = { id: 'exa-q3', title: 'EXA earnings', date: '2026-12-16', dateConfidence: 'confirmed' as const, tickers: ['EXA'], category: 'earnings', dataSource: 'live' as const };
    const coming = async (readAt: string | null) => {
      serve({ ...base, held: ['EXA'], catalysts: [{ ...event, readAt }], headlines: [{ headline: 'Wall Street climbs as yields ease', source: 'Reuters', url: 'https://example.com/a', at: '2026-12-10T20:00:00Z' }] });
      render(<MarketStoryCard full />);
      return (await screen.findByText(/EXA earnings/)).parentElement!.textContent!;
    };
    expect(await coming('2026-12-09T20:00:00Z')).toMatch(/Lyra calendar · Read \w{3}, (9|10) Dec/);
    const story = screen.getByText(/Wall Street climbs/).parentElement!.textContent!;
    expect(story).toMatch(/Reuters · Published \w{3}, 1[01] Dec/);
    expect(story).not.toContain('Read ');
    cleanup();
    // No read time stored: nothing is said, rather than a day that has not come.
    expect(await coming(null)).toMatch(/Lyra calendar$/);
  });

  it('says plainly what is empty and invents nothing for it', async () => {
    serve(base);
    const { container } = render(<MarketStoryCard full />);
    await screen.findByText(/S&P 500/);
    expect(container.textContent).toContain('No company events read yet.');
    expect(container.textContent).toContain('Nothing dated in the next two weeks for your names.');
  });

  it('shows two original world-event links with each publisher and read time, outside the causal beat', async () => {
    serve({ ...base, worldEvents: [{ headline: 'Country signs trade pact', origins: [
      { publisherId: 'reuters', publisherGroup: 'thomson-reuters', publisherName: 'Reuters', originalUrl: 'https://www.reuters.com/world/pact', headline: 'Country signs trade pact', publishedAt: '2026-12-10T20:00:00Z', readAt: '2026-12-10T21:00:00Z' },
      { publisherId: 'ap', publisherGroup: 'associated-press', publisherName: 'Associated Press', originalUrl: 'https://apnews.com/article/pact', headline: 'Country signs trade pact', publishedAt: '2026-12-10T20:10:00Z', readAt: '2026-12-10T21:20:00Z' },
    ] }] });
    render(<MarketStoryCard full />);
    const agree = await screen.findByRole('region', { name: 'Where sources agree' });
    expect(agree.textContent).toContain('2 independent sources reported');
    expect(agree.querySelectorAll('a').length).toBe(2);
    expect(agree.textContent).toContain('Reuters');
    expect(agree.textContent).toContain('Associated Press');
    expect(agree.textContent?.match(/Published/g)?.length).toBe(2);
    expect(agree.textContent?.match(/Read/g)?.length).toBe(2);
    expect(screen.getByRole('region', { name: 'Why' }).textContent).toContain('No company events read yet.');
  });

  it('does not call a failed crossover read an empty market', async () => {
    serve({ ...base, crossoverStatus: 'unavailable' });
    const { container } = render(<MarketStoryCard full />);
    await screen.findByText(/S&P 500/);
    expect(container.textContent).toContain('Crossover signals could not be read just now.');
    expect(container.textContent).not.toContain('No names or themes where several independent sources agree yet.');
  });

  it('says it could not read the story, and shows no sentence, when the server fails', async () => {
    serve('fail');
    const { container } = render(<MarketStoryCard />);
    expect(await screen.findByText(/could not be read just now/)).toBeTruthy();
    expect(container.textContent).not.toContain('S&P 500');
  });

  it('opens an outlet link in a new tab safely, and every link and text is at the size floor', async () => {
    serve({ ...base, held: ['NVDA'], headlines: [{ headline: 'NVIDIA raises guidance', source: 'Reuters', url: 'https://example.com/nvda', at: '2026-12-10T14:00:00Z' }], signals: [{ symbol: 'NVDA', companyName: 'NVIDIA', score: 70, scoreDelta: 2, status: 'strong_setup', priceChange1d: 4.2, lastUpdated: '2026-12-10T21:00:00Z', dataSource: 'live' }] });
    const { container } = render(<MarketStoryCard full />);
    await screen.findByText(/S&P 500/);
    const out = [...container.querySelectorAll('a')].filter((a) => a.getAttribute('href')?.startsWith('https://'));
    for (const a of out) {
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toContain('noopener');
    }
    for (const a of container.querySelectorAll('a')) expect(a.className).toContain('min-h-[44px]');
    expect(container.innerHTML).not.toMatch(/text-\[(8|9|10|11)px\]/);
    expect(container.textContent).not.toContain('Open the full story');
  });

  it('asks for free explanation only on a tap and keeps sourced facts on model failure', async () => {
    const payload = { ...base, headlines: [{ headline: 'Fed held rates', source: 'Reuters', url: 'https://example.com/fed', at: '2026-12-10T20:00:00Z' }] };
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => url === '/api/market-story'
      ? Response.json(payload)
      : Response.json({ ok: false, reason: 'free_pool_exhausted' }));
    vi.stubGlobal('fetch', fetchMock);
    const { container } = render(<MarketStoryCard full />);
    const button = await screen.findByRole('button', { name: 'Explain these facts' });
    expect(screen.getByText(/holdings and watchlist are not sent to the model/)).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.click(button);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/ai/market-story');
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toMatchObject({ asked: true });
    expect(await screen.findByText(/sourced story is still here/)).toBeTruthy();
    expect(container.textContent).toContain('S&P 500');
    expect(screen.getAllByRole('link', { name: /Lyra market snapshot/ }).length).toBeGreaterThan(0);
  });

  it('shows checked model wording beside the server source link after a tap', async () => {
    const payload = { ...base, headlines: [{ headline: 'Fed held rates', source: 'Reuters', url: 'https://example.com/fed', at: '2026-12-10T20:00:00Z' }] };
    const fetchMock = vi.fn(async (url: string) => url === '/api/market-story'
      ? Response.json(payload)
      : Response.json({ ok: true, timeZone: 'Australia/Sydney', lines: [{ id: 'market', text: 'The S&P 500 rose 1.2%.', authored: true, observedAt: '2026-12-10T21:05:00Z', source: { name: 'Lyra market snapshot', url: '/economy' } }] }));
    vi.stubGlobal('fetch', fetchMock);
    render(<MarketStoryCard full />);
    fireEvent.click(await screen.findByRole('button', { name: 'Explain these facts' }));
    expect(await screen.findByText('Checked explanation')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Checked model explanation' }).querySelector('a')?.getAttribute('href')).toBe('/economy');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

it('recovers a missing story on demand without requesting a model explanation', async () => {
  const request = vi.fn().mockResolvedValueOnce(new Response('no', { status: 503 })).mockResolvedValueOnce(Response.json(base));
  vi.stubGlobal('fetch', request);
  render(<MarketStoryCard full />);
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect((await screen.findAllByRole('link', { name: /Lyra market snapshot/ })).length).toBeGreaterThan(0);
  expect(request.mock.calls.map(([url]) => url)).toEqual(['/api/market-story', '/api/market-story']);
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
});
