// @vitest-environment jsdom
/**
 * Home's World markets card (off by default). It asks for the stored world board only while the
 * reader has it on, tells loading, nothing stored, could not read and the board apart, says the day
 * its closes are from once, and never calls an old board today's.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandLayout } from '@/components/CommandLayout';
import { HomeWorld, SimpleWorld } from '@/components/simple/SimpleWorld';
import { HOME_WIDGETS } from '@/lib/command-layout';
import type { WorldCard } from '@/lib/world/text';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const CARD: WorldCard = {
  asOf: '2026-12-17T21:05:00.000Z',
  freshUntil: '2026-12-17T21:15:00.000Z',
  rows: [
    { region: 'asia', label: 'Asia', index: 'Nikkei 225', change: '-3.8%', tone: 'down', trading: false, day: 'Thu 17 Dec close', session: '2026-12-17', since: null },
    { region: 'europe', label: 'Europe', index: 'STOXX 600', change: '-0.6%', tone: 'down', trading: false, day: 'Thu 17 Dec close', session: '2026-12-17', since: null },
    { region: 'us', label: 'United States', index: 'S&P 500', change: '+0.3%', tone: 'up', trading: false, day: 'Thu 17 Dec close', session: '2026-12-17', since: null },
    { region: 'australia', label: 'Australia', index: 'ASX 200', change: '-2.4%', tone: 'down', trading: true, day: 'Fri 18 Dec session', session: '2026-12-18', since: null },
  ],
};

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  // Sun 20 Dec 2026, 4pm in Sydney. Only the clock is held; timers run.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-20T05:00:00Z'));
  installMemoryStorage();
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'America/New_York' } as Intl.ResolvedDateTimeFormatOptions);
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const worldCalls = () => fetchMock.mock.calls.filter(([url]) => String(url) === '/api/updates/world');
const settle = () => act(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
});

describe('World markets on Home', () => {
  it('is off until the reader adds it, and an off card sends no request', async () => {
    expect(HOME_WIDGETS.world.on).toBeUndefined();
    render(<CommandLayout sections={[{ id: 'markets-tape', node: <p>tape</p> }, { id: 'world', node: <HomeWorld /> }]} />);
    await settle();
    expect(document.querySelector('[data-widget="world"]')).toBeNull();
    expect(worldCalls()).toHaveLength(0);
  });

  it('asks once when the reader turns it on, and shows the board', async () => {
    fetchMock.mockResolvedValue(answer({ ok: true, status: 'stored', card: CARD }));
    render(<CommandLayout sections={[{ id: 'markets-tape', node: <p>tape</p> }, { id: 'world', node: <HomeWorld /> }]} />);
    fireEvent.click(screen.getByText('Customise'));
    fireEvent.click(document.querySelector('[role="dialog"] button[aria-label="Add World markets"]') as HTMLButtonElement);
    await settle();
    expect(worldCalls()).toHaveLength(1);
    const card = document.querySelector('[data-widget="world"]') as HTMLElement;
    expect(card.textContent).toContain("Thursday's close");
    expect(card.textContent).toContain('Nikkei 225');
    expect(card.textContent).toContain('-3.8%');
  });

  it('says it could not read, never that nothing is stored, and Try again asks again', async () => {
    fetchMock.mockResolvedValueOnce(answer({ ok: false, reason: 'store_unavailable' }, 503));
    fetchMock.mockResolvedValueOnce(answer({ ok: true, status: 'stored', card: CARD }));
    render(<HomeWorld />);
    await settle();
    expect(document.body.textContent).toContain('Could not read the stored world board.');
    expect(document.body.textContent).not.toContain('No closes read yet');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await settle();
    expect(worldCalls()).toHaveLength(2);
    expect(document.body.textContent).toContain('United States');
  });

  it('treats a network failure as could not read', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    render(<HomeWorld />);
    await settle();
    expect(document.body.textContent).toContain('Could not read the stored world board.');
  });

  it('says plainly when nothing is stored or recorded, in the header alone', async () => {
    fetchMock.mockResolvedValue(answer({ ok: true, status: 'empty' }));
    render(<HomeWorld />);
    await settle();
    expect(screen.getByText('No closes read yet')).toBeTruthy();
    expect(document.body.textContent).not.toContain('Could not read');
    expect(document.querySelectorAll('li')).toHaveLength(0);
  });

  it('with no board stored, shows each region\'s recorded close under the day most share, and an older one with its own day, never trading', async () => {
    const recorded = {
      rows: [
        { region: 'asia', label: 'Asia', index: 'Nikkei 225', change: '-3.8%', tone: 'down', trading: false, day: 'Fri 18 Dec close', session: '2026-12-18', since: null },
        { region: 'europe', label: 'Europe', index: null, change: null, tone: 'flat', trading: false, day: 'No index close recorded', session: null, since: null },
        { region: 'us', label: 'United States', index: 'S&P 500', change: '+0.3%', tone: 'up', trading: false, day: 'Thu 17 Dec close', session: '2026-12-17', since: null },
      ],
    };
    fetchMock.mockResolvedValue(answer({ ok: true, status: 'recorded', card: recorded }));
    render(<HomeWorld />);
    await settle();
    const text = document.body.textContent ?? '';
    // Two days tie here, so the header takes the newer and the older row still says its own.
    expect(screen.getByText("Friday's close")).toBeTruthy();
    expect(screen.getByText('Nikkei 225')).toBeTruthy();
    expect(text).toContain('S&P 500 · Thu 17 Dec close');
    expect(text).toContain('No index close recorded');
    expect(text).not.toMatch(/Trading now|Was trading|No closes read/);
    expect(worldCalls()).toHaveLength(1);
  });

  it('holds the board shape while it loads: the same rows, blank', () => {
    const { container, rerender } = render(<SimpleWorld read={{ status: 'loading' }} />);
    expect(container.querySelectorAll('[data-world-placeholder] > li')).toHaveLength(CARD.rows.length);
    rerender(<SimpleWorld read={{ status: 'stored', card: CARD }} nowMs={Date.parse('2026-12-18T01:00:00Z')} />);
    expect(container.querySelectorAll('ul > li')).toHaveLength(CARD.rows.length);
  });

  it('says a market is trading now only while the board is fresh, and as of the read after that', () => {
    const australia = () => [...document.querySelectorAll('li')].find((li) => li.textContent?.startsWith('Australia'))?.textContent ?? '';
    // Read at 21:05 UTC and fresh until 21:15: four minutes later the market is trading now.
    const { rerender } = render(<SimpleWorld read={{ status: 'stored', card: CARD }} nowMs={Date.parse('2026-12-17T21:09:00Z')} />);
    expect(australia()).toContain('ASX 200 · Trading now');
    // Six hours later the stored board cannot say what the market is doing now.
    rerender(<SimpleWorld read={{ status: 'stored', card: CARD }} nowMs={Date.parse('2026-12-18T03:05:00Z')} />);
    expect(australia()).toContain('ASX 200 · Was trading when read');
    expect(document.body.textContent).not.toContain('Trading now');
  });

  it('says the shared close once, by its weekday for a week and by its date after that, never as today', () => {
    const row = (region: string) => [...document.querySelectorAll('li')].find((li) => li.textContent?.startsWith(region))?.textContent ?? '';
    const { container, rerender } = render(<SimpleWorld read={{ status: 'stored', card: CARD }} nowMs={Date.parse('2026-12-18T05:00:00Z')} />);
    expect(screen.getByText("Thursday's close")).toBeTruthy();
    expect(row('Asia')).not.toContain('close');
    expect(row('Europe')).not.toContain('close');
    rerender(<SimpleWorld read={{ status: 'stored', card: CARD }} nowMs={Date.parse('2026-12-24T05:00:00Z')} />);
    expect(screen.getByText('Thu 17 Dec close')).toBeTruthy();
    expect(container.textContent).not.toContain("Thursday's");
    expect(container.textContent?.toLowerCase()).not.toContain('today');
  });

  it('a market that closed on another day says its own day beside the others', () => {
    const [asia, ...others] = CARD.rows;
    const card = { ...CARD, rows: [{ ...asia!, day: 'Wed 16 Dec close', session: '2026-12-16' }, ...others] };
    render(<SimpleWorld read={{ status: 'stored', card }} nowMs={Date.parse('2026-12-18T05:00:00Z')} />);
    expect(screen.getByText("Thursday's close")).toBeTruthy();
    expect(screen.getByText('Nikkei 225 · Wed 16 Dec close')).toBeTruthy();
  });

  it('writes a day with no comma, though the board it is sent may carry one', () => {
    const [asia, ...others] = CARD.rows;
    const card = { ...CARD, rows: [{ ...asia!, day: 'Wed, 16 Dec close', session: '2026-12-16', since: 'Mon, 14 Dec' }, ...others] };
    render(<SimpleWorld read={{ status: 'stored', card }} nowMs={Date.parse('2026-12-18T05:00:00Z')} />);
    expect(screen.getByText('Nikkei 225 · Wed 16 Dec close, change since Mon 14 Dec')).toBeTruthy();
  });
});
