// @vitest-environment jsdom
/** Setup keeps completed-run coverage separate from today's visible score categories. */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarketUniverseSelector } from '../MarketUniverseSelector';

const configured = vi.fn(() => true);
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => configured() }));

const show = (body: unknown) => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => body })));
  return render(<MarketUniverseSelector selection={{} as never} onChange={() => {}} onNext={() => {}} />);
};
const tileFigures = (view: HTMLElement) => [...view.querySelectorAll('[title] > span:nth-child(2)')].map((node) => Number(node.textContent));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  configured.mockReturnValue(true);
});

describe('the sector tiles', () => {
  it('keeps sector tile counts separate from same-run scan coverage', async () => {
    const categories = { semiconductor: 40, software: 30, ai_infrastructure: 12, something_new: 10, unknown: 7 };
    const { container } = show({ count: 99, categories, coverage: { listed: 110, scored: 95, priceOnly: 8 } });
    await waitFor(() => expect(screen.getByText(/Scored on the last completed scan: 95 of 110 listed names\. Prices only: 8\./)).toBeTruthy());
    expect(tileFigures(container).reduce((sum, n) => sum + n, 0)).toBe(99);
    expect(screen.getByTitle('Other · 17 names')).toBeTruthy();
    // Other is a tile, not a sector.
    expect(screen.getByText('3 sectors · always on')).toBeTruthy();
  });

  it('are what the step says is scanned, not one sector word', async () => {
    const { container } = show({ count: 9, categories: { semiconductor: 4, consumer_internet: 3, small_cap_emergence: 2 } });
    await waitFor(() => expect(screen.getByText(/Lyra scans US \(NASDAQ\/NYSE\) names about twice an hour/)).toBeTruthy());
    expect(container.textContent).toContain('current scored names span 3 sectors');
    expect(container.textContent).not.toMatch(/\btech\b/i);
  });

  it('use theme ink for their lettering in the light theme, and the sweep colour in the dark', async () => {
    show({ count: 3, categories: { semiconductor: 3 } });
    const tile = await screen.findByTitle('Semiconductors · 3 names');
    expect(tile.className).toContain('[[data-theme=light]_&]:text-ink');
    expect(tile.className).toContain('text-[rgb(var(--tile))]');
    expect(tile.style.color).toBe('');
  });

  it('draw their figures stronger in the dark theme, and as before in the light', async () => {
    show({ count: 3, categories: { semiconductor: 3 } });
    await waitFor(() => expect(screen.getByTitle('Semiconductors · 3 names')).toBeTruthy());
    const figure = screen.getByTitle('Semiconductors · 3 names').lastElementChild as HTMLElement;
    expect(figure.className.split(' ')).toContain('opacity-80');
    expect(figure.className.split(' ')).toContain('[[data-theme=light]_&]:opacity-70');
  });

  it('are not drawn, and no sector is named as scanned, when the list cannot be read', async () => {
    const { container } = show({ count: null, categories: null });
    await waitFor(() => expect(screen.getByText(/Coverage counts are unavailable/)).toBeTruthy());
    expect(container.textContent).not.toMatch(/sectors|Semiconductors|Emerging small caps/i);
  });

  it('are not drawn while the list is loading', () => {
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    const { container } = render(<MarketUniverseSelector selection={{} as never} onChange={() => {}} onNext={() => {}} />);
    expect(container.textContent).not.toMatch(/sectors|Semiconductors|Emerging small caps/i);
  });

  it('hold their space while loading and say so when the read fails', async () => {
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    const loading = render(<MarketUniverseSelector selection={{} as never} onChange={() => {}} onNext={() => {}} />);
    expect(loading.container.querySelectorAll('[data-holds-tiles] .grid > div')).toHaveLength(10);
    expect(screen.queryByText('Data unavailable')).toBeNull();
    cleanup();
    const failed = show({ count: null, categories: null });
    await waitFor(() => expect(screen.getByText('Data unavailable')).toBeTruthy());
    expect(failed.container.querySelector('[data-holds-tiles]')).toBeTruthy();
  });

  it('name only the sectors the read returns', async () => {
    show({ count: 3, categories: { semiconductor: 3 } });
    await waitFor(() => expect(screen.getByTitle('Semiconductors · 3 names')).toBeTruthy());
    expect(screen.queryByText('Emerging small caps')).toBeNull();
  });

  it('are not listed without an account, which cannot read the scan', () => {
    configured.mockReturnValue(false);
    const { container } = show({});
    expect(container.textContent).toContain('The account scan covers more US names across sectors.');
    expect(container.textContent).not.toMatch(/\d|Sectors in the full scan|Semiconductors|Emerging small caps/);
  });
});
