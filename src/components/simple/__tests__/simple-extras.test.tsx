// @vitest-environment jsdom
/** The four small Home cards: Tip of the day, Ask Lyra, Date and weather, Practice trading. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleAsk } from '@/components/simple/SimpleAsk';
import { SimpleDateWeather } from '@/components/simple/SimpleDateWeather';
import { SimplePractice, practiceChange } from '@/components/simple/SimplePractice';
import { SimpleTip, tipFor, tipIndexFor } from '@/components/simple/SimpleTip';
import { adviceFindings } from '@/lib/ai/guardrails/engine';
import { SOURCED_FACTS, sourcedFacts, type FinanceFact } from '@/lib/finance-facts';
import { OPEN_LAUNCHER_EVENT } from '@/lib/launcher-events';
import { emptyPaperAccountSummary, type PaperAccountSummary } from '@/lib/trading/paper-account-store';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Tip of the day', () => {
  const dayAfter = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

  it('picks the same fact for the same day, and moves one along each day, across a month end too', () => {
    expect(tipIndexFor('2026-12-18', 40)).toBe(tipIndexFor('2026-12-18', 40));
    expect(tipIndexFor('2026-12-19', 40)).toBe((tipIndexFor('2026-12-18', 40) + 1) % 40);
    expect(tipIndexFor('2027-01-01', 40)).toBe((tipIndexFor('2026-12-31', 40) + 1) % 40);
  });

  it('shows every fact once before any comes round again', () => {
    const turn = SOURCED_FACTS.map((_, days) => tipFor(dayAfter('2026-12-24', days))!.id);
    expect(new Set(turn).size).toBe(SOURCED_FACTS.length);
    expect(tipFor(dayAfter('2026-12-24', SOURCED_FACTS.length))!.id).toBe(turn[0]);
  });

  it('shows the day\'s fact whole, and offers no other', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T01:00:00Z') });
    try {
      render(<SimpleTip />);
      const fact = tipFor('2026-12-24')!;
      expect(document.querySelector('[data-tip]')?.textContent?.replace(/\s+/g, '')).toBe(fact.body.replace(/\s+/g, ''));
      expect(screen.queryByRole('button')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('names where the fact was checked, as a link to that page', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T01:00:00Z') });
    try {
      render(<SimpleTip />);
      const fact = tipFor('2026-12-24')!;
      const link = screen.getByRole('link');
      expect(link.textContent).toContain(fact.source);
      expect(link.getAttribute('href')).toBe(fact.url);
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toContain('noopener');
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows nothing when no fact has a source', () => {
    expect(tipFor('2026-12-24', [])).toBeNull();
  });
});

describe('the facts a screen may show', () => {
  const fact = (over: Partial<FinanceFact>): FinanceFact => ({ id: 'a', term: 'A', body: 'A fact.', category: 'history', ...over });

  it('keeps only a fact with a source and an https page, and never one filed as advice', () => {
    const kept = sourcedFacts([
      fact({ id: 'no-source' }),
      fact({ id: 'no-page', source: 'ASX' }),
      fact({ id: 'plain-http', source: 'ASX', url: 'http://example.test/a' }),
      fact({ id: 'blank-source', source: '  ', url: 'https://example.test/a' }),
      fact({ id: 'advice', source: 'ASX', url: 'https://example.test/a', category: 'advice' }),
      fact({ id: 'kept-b', source: 'ASX', url: 'https://example.test/b' }),
      fact({ id: 'kept-a', source: 'RBA', url: 'https://example.test/a' }),
    ]);
    expect(kept.map((item) => item.id)).toEqual(['kept-a', 'kept-b']);
  });

  it('holds facts in Lyra\'s own library, and none of them reads as advice', () => {
    expect(SOURCED_FACTS.length).toBeGreaterThan(20);
    for (const item of SOURCED_FACTS) expect(adviceFindings(item.body), item.id).toEqual([]);
  });
});

describe('Ask Lyra', () => {
  it('is one row that opens Ask, the same for every reader, and asks nothing of the server', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const heard = vi.fn();
    window.addEventListener(OPEN_LAUNCHER_EVENT, heard);
    const { container } = render(<SimpleAsk />);
    expect(screen.getByText('About any name or your book')).toBeTruthy();
    expect(container.querySelectorAll('button, a')).toHaveLength(1);
    const row = screen.getByRole('button', { name: 'Ask Lyra' });
    expect(row.className).toContain('min-h-11');
    // The whole header is the target, not only the arrow.
    expect(row.className).toContain('after:inset-0');
    fireEvent.click(row);
    window.removeEventListener(OPEN_LAUNCHER_EVENT, heard);
    expect(heard).toHaveBeenCalledTimes(1);
    expect((heard.mock.calls[0]?.[0] as CustomEvent).detail).toEqual({ slot: 'chat' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('Date and weather', () => {
  const stub = (weather: boolean) => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
      ok: weather,
      json: async () => (url.includes('geocoding') ? { results: [{ name: 'Sydney', latitude: -33.9, longitude: 151.2, country_code: 'AU' }] } : { current: { temperature_2m: 26.2, weather_code: 0 } }),
    })));
  };

  it('credits Open-Meteo and shows the city and temperature', async () => {
    stub(true);
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'Australia/Sydney' } as Intl.ResolvedDateTimeFormatOptions);
    const { container } = render(<SimpleDateWeather />);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    await vi.waitFor(() => { if (!container.querySelector('[data-weather]')) throw new Error('no weather'); });
    expect(container.textContent).toContain('Sydney · 26°C');
    expect(screen.getByRole('link', { name: 'Open-Meteo' }).getAttribute('href')).toBe('https://open-meteo.com/');
  });

  it('says no city found when the device zone gives none', async () => {
    stub(false);
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: '' } as Intl.ResolvedDateTimeFormatOptions);
    render(<SimpleDateWeather />);
    expect(await screen.findByText('No city found')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Open-Meteo' })).toBeNull();
  });
});

describe('Practice trading', () => {
  const traded = (extra: Partial<PaperAccountSummary> = {}): PaperAccountSummary => ({ ...emptyPaperAccountSummary(), fillCount: 2, openPositions: 1, closedTrades: 1, startingEquity: 100_000, equity: 101_240, ...extra });

  it('says pretend money in named US dollars, with the change since the start', () => {
    const { container } = render(<SimplePractice account={traded()} />);
    expect(screen.getByText('Pretend money')).toBeTruthy();
    expect(container.textContent).toContain('US$101,240.00');
    expect(container.textContent).toContain('+US$1,240.00 (+1.2%) since you started');
    // How many trades are open and closed is on the page it opens.
    expect(container.textContent).not.toMatch(/\d open|\d closed/);
  });

  it('says US$ for an account opened in US dollars, and A$ for one opened in Australian dollars', () => {
    const shown = (currency: string) => render(<SimplePractice account={{ ...traded(), currency }} />).container.textContent ?? '';
    expect(shown('USD')).toContain('US$101,240.00');
    expect(shown('AUD')).toContain('A$101,240.00');
  });

  it('names the rate its total was worked out with, and the day of it', () => {
    const { container } = render(<SimplePractice account={{ ...traded(), currency: 'AUD', rates: [{ rate: 1.5, from: 'USD', to: 'AUD', session: '2026-12-24' }] }} />);
    expect(container.textContent).toContain('Exchange rate for USD: Yahoo Finance, 24 Dec');
    cleanup();
    expect(render(<SimplePractice account={traded()} />).container.textContent).not.toContain('Exchange rate');
  });

  it('names where its prices are from and which close, and nothing when no share is priced', () => {
    const held = { symbol: 'NWRA', quantity: 2, avgEntryPrice: 10, currentPrice: 11, marketValue: 22, unrealisedPnl: 2, unrealisedPnlPct: 10 };
    const priced = { ...traded(), positions: [held as PaperAccountSummary['positions'][number]], priceSessions: [{ market: 'US', open: true, early: true, day: '2026-12-24' }] as PaperAccountSummary['priceSessions'] };
    expect(render(<SimplePractice account={priced} />).container.textContent).toContain('Prices: Yahoo Finance, session open');
    cleanup();
    expect(render(<SimplePractice account={traded()} />).container.textContent).not.toContain('Yahoo Finance');
  });

  it('says when a share with no price is counted at its entry price, and gives no change for it', () => {
    const held = { symbol: 'NWRB', quantity: 2, avgEntryPrice: 10, currentPrice: 10, marketValue: 20, unrealisedPnl: 0, unrealisedPnlPct: 0, priceMissing: true };
    const { container } = render(<SimplePractice account={{ ...traded(), positions: [held as PaperAccountSummary['positions'][number]] }} />);
    expect(container.textContent).toContain('A price is missing, so that position is valued at entry');
    expect(container.textContent).toContain('US$101,240.00');
    expect(container.textContent).not.toContain('since you started');
  });

  it('names a loss with a minus and no invented figure for an empty account', () => {
    expect(practiceChange({ equity: 99_000, startingEquity: 100_000 })?.text).toBe('-US$1,000.00 (-1.0%) since you started');
    expect(practiceChange({ equity: 0, startingEquity: 0 })).toBeNull();
  });

  it('says it could not be read when it was not, never that there are no trades', () => {
    const { container } = render(<SimplePractice account={null} />);
    expect(container.textContent).toContain('Could not be read just now');
    expect(container.textContent).not.toMatch(/No (paper|pretend) trades yet/);
  });

  it('says there are no practice trades yet and offers the first one', () => {
    const { container } = render(<SimplePractice account={emptyPaperAccountSummary()} />);
    expect(screen.getByText('No practice trades yet')).toBeTruthy();
    expect(container.querySelector('a[href="/paper-bot?tour=true"]')).toBeTruthy();
    expect(container.textContent).not.toContain('US$');
  });
});
