// @vitest-environment jsdom
/** The market story card: sourced lines, links back, the reader's own time, honest gaps (row 527). */
import { cleanup, render, screen } from '@testing-library/react';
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
    const { container } = render(<MarketStoryCard />);
    expect(await screen.findByText(/S&P 500/)).toBeTruthy();
    const links = screen.getAllByRole('link', { name: /Lyra market snapshot/ });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link.getAttribute('href')).toBe('/economy');
    expect(container.textContent).toMatch(/Read \w{3}, \d+ \w{3}/);
    expect(container.textContent).toMatch(/Times are in your time zone \(/);
  });

  it('says plainly what is empty and invents nothing for it', async () => {
    serve(base);
    const { container } = render(<MarketStoryCard />);
    await screen.findByText(/S&P 500/);
    expect(container.textContent).toContain('No company events read yet.');
    expect(container.textContent).toContain('Nothing dated in the next two weeks for your names.');
  });

  it('does not call a failed crossover read an empty market', async () => {
    serve({ ...base, crossoverStatus: 'unavailable' });
    const { container } = render(<MarketStoryCard />);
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
});
