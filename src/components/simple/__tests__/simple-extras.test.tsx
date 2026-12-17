// @vitest-environment jsdom
/** The four small Home cards: Tip of the day, Ask Lyra, Date and weather, Practice trading. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleAsk, askCostLines } from '@/components/simple/SimpleAsk';
import { SimpleDateWeather } from '@/components/simple/SimpleDateWeather';
import { SimplePractice, practiceChange } from '@/components/simple/SimplePractice';
import { SimpleTip, tipIndexFor } from '@/components/simple/SimpleTip';
import { FINANCE_FACTS } from '@/lib/finance-facts';
import { OPEN_LAUNCHER_EVENT } from '@/lib/launcher-events';
import { emptyPaperAccountSummary, type PaperAccountSummary } from '@/lib/trading/paper-account-store';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Tip of the day', () => {
  it('picks the same tip for the same day, and a different one for the next', () => {
    expect(tipIndexFor('2026-12-18', 40)).toBe(tipIndexFor('2026-12-18', 40));
    expect(tipIndexFor('2026-12-18', 40)).not.toBe(tipIndexFor('2026-12-19', 40));
  });

  it('shows one tip, and Next tip changes it', () => {
    render(<SimpleTip />);
    const first = document.querySelector('p.font-semibold')?.textContent;
    expect(FINANCE_FACTS.some((fact) => fact.term === first)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Next tip' }));
    expect(document.querySelector('p.font-semibold')?.textContent).not.toBe(first);
  });

  it('has no arrow, because it opens nothing', () => {
    const { container } = render(<SimpleTip />);
    expect(container.querySelector('a[title="See all"]')).toBeNull();
  });
});

describe('Ask Lyra', () => {
  it('keeps the cost words for each case', () => {
    expect(askCostLines({ free: true, hosted: true }).join(' ')).toContain('free open-source model');
    expect(askCostLines({ free: false, hosted: true }).join(' ')).toContain('hosted beta model');
    expect(askCostLines({ free: false, hosted: false }).join(' ')).toContain('your own key');
  });

  it('opens Ask from its one button', () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => null })));
    const heard = vi.fn();
    window.addEventListener(OPEN_LAUNCHER_EVENT, heard);
    render(<SimpleAsk />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask Lyra' }));
    window.removeEventListener(OPEN_LAUNCHER_EVENT, heard);
    expect(heard).toHaveBeenCalledTimes(1);
    expect((heard.mock.calls[0]?.[0] as CustomEvent).detail).toBe('chat');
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

  it('says paper money in named US dollars, with the change since the start', () => {
    const { container } = render(<SimplePractice account={traded()} />);
    expect(screen.getByText('Paper money')).toBeTruthy();
    expect(container.textContent).toContain('US$101,240.00');
    expect(container.textContent).toContain('+US$1,240.00 (+1.2%) since you started');
  });

  it('names a loss with a minus and no invented figure for an empty account', () => {
    expect(practiceChange({ equity: 99_000, startingEquity: 100_000 })?.text).toBe('-US$1,000.00 (-1.0%) since you started');
    expect(practiceChange({ equity: 0, startingEquity: 0 })).toBeNull();
  });

  it('says there are no paper trades yet and offers the first one', () => {
    const { container } = render(<SimplePractice account={emptyPaperAccountSummary()} />);
    expect(screen.getByText('No paper trades yet')).toBeTruthy();
    expect(container.querySelector('a[href="/paper-bot?tour=true"]')).toBeTruthy();
    expect(container.textContent).not.toContain('US$');
  });
});
