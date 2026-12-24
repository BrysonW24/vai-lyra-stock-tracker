// @vitest-environment jsdom
/** The four small Home cards: Tip of the day, Ask Lyra, Date and weather, Practice trading. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleAsk } from '@/components/simple/SimpleAsk';
import { SimpleDateWeather } from '@/components/simple/SimpleDateWeather';
import { SimplePractice, practiceChange } from '@/components/simple/SimplePractice';
import { ONE_SENTENCE_TIPS, SimpleTip, tipIndexFor, tipLine } from '@/components/simple/SimpleTip';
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

  it('shows one tip as one sentence, and Next tip changes it', () => {
    render(<SimpleTip />);
    const shown = () => document.querySelector('[data-tip]')?.textContent;
    const first = shown();
    expect(ONE_SENTENCE_TIPS.map(tipLine)).toContain(first);
    fireEvent.click(screen.getByRole('button', { name: 'Next tip' }));
    expect(shown()).not.toBe(first);
    expect(ONE_SENTENCE_TIPS.map(tipLine)).toContain(shown());
  });

  it('never cuts a longer tip to fit: only whole one-sentence tips are in the list', () => {
    expect(ONE_SENTENCE_TIPS.length).toBeGreaterThan(30);
    for (const fact of ONE_SENTENCE_TIPS) expect(fact.body.trim()).not.toMatch(/[.!?]\s/);
  });

  it('says what a sentence is about when it does not name it', () => {
    expect(tipLine({ term: 'EPS', body: 'Earnings per share is profit divided by shares.' })).toBe('EPS: Earnings per share is profit divided by shares.');
    expect(tipLine({ term: 'Alpha', body: 'Alpha is the return above the market.' })).toBe('Alpha is the return above the market.');
  });

  it('has no arrow, because it opens nothing', () => {
    const { container } = render(<SimpleTip />);
    expect(container.querySelectorAll('a')).toHaveLength(0);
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

  it('says paper money in named US dollars, with the change since the start', () => {
    const { container } = render(<SimplePractice account={traded()} />);
    expect(screen.getByText('Paper money')).toBeTruthy();
    expect(container.textContent).toContain('US$101,240.00');
    expect(container.textContent).toContain('+US$1,240.00 (+1.2%) since you started');
    // How many trades are open and closed is on the page it opens.
    expect(container.textContent).not.toMatch(/\d open|\d closed/);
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

  it('says there are no paper trades yet and offers the first one', () => {
    const { container } = render(<SimplePractice account={emptyPaperAccountSummary()} />);
    expect(screen.getByText('No paper trades yet')).toBeTruthy();
    expect(container.querySelector('a[href="/paper-bot?tour=true"]')).toBeTruthy();
    expect(container.textContent).not.toContain('US$');
  });
});
