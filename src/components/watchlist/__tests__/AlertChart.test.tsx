// @vitest-environment jsdom
/** The chart on the alerts sheet shades only alerts that are really sent. */
import type { ReactElement } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBookAlerts } from '@/components/watchlist/BookAlerts';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '@/lib/notifications/types';

const asked = vi.hoisted(() => vi.fn());
vi.mock('@/lib/request-holding-closes', () => ({ requestHoldingCloses: asked }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true }));

const HEARS = 'You hear when the line enters a shaded part';
const series = { dates: ['2026-10-01', '2026-11-24', '2026-12-10', '2026-12-23'], closes: [60, 98, 101, 102], lastDayFinished: true };
const on = { ...DEFAULT_NOTIFICATION_PREFERENCES, pushEnabled: true, portfolioMovementAlerts: true, watchlistMovementAlerts: true, levelAlerts: true, mutedSymbols: [] as string[] };

function Book({ kind, level, startPrice = 100 }: { kind: 'portfolio' | 'watchlist'; level?: number; startPrice?: number | null }) {
  const names = [{ id: 'a', symbol: 'NVDA', companyName: 'NVIDIA', targetBuyZone: level, movementAlertPcts: [-5, 5], startPrice: startPrice ?? undefined }];
  const { bell, sheet } = useBookAlerts({ names, kind, solo: false });
  return <>{bell('NVDA')}{sheet}</>;
}

async function open(book: ReactElement, preferences: object = {}, movesUsed: object | null = {}) {
  vi.stubGlobal('fetch', async () => Response.json({ ok: true, movesUsed, preferences: { ...on, ...preferences } }));
  render(book);
  fireEvent.click(await screen.findByRole('button', { name: 'Alerts for NVDA' }));
}
const areas = () => [...document.querySelectorAll('[data-alert-area]')].map((area) => area.getAttribute('data-alert-area'));
const names = () => [...document.querySelectorAll('[data-level-name]')].map((name) => name.textContent);

beforeEach(() => {
  asked.mockReset().mockResolvedValue({ NVDA: series });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the chart on the alerts sheet', () => {
  it('shades a holding past its next move each way, over the last 30 days, and asks by ticker alone', async () => {
    await open(<Book kind="portfolio" />);
    expect(await screen.findByText(HEARS)).toBeTruthy();
    expect(areas()).toEqual(['above', 'below']);
    expect(names()).toEqual(['+5%', 'Bought', '-5%']);
    expect(screen.getByRole('img', { name: /^NVDA daily closes, 24 Nov to 23 Dec, .*Shaded: from US\$105\.00 up and from US\$95\.00 down$/ })).toBeTruthy();
    expect(screen.getByText('Yahoo Finance daily closes, to 23 Dec')).toBeTruthy();
    expect(asked).toHaveBeenCalledWith('NVDA', '1y');
  });

  it('shades only the level on a watched name, whose moves are not sent yet', async () => {
    await open(<Book kind="watchlist" level={97} />);
    expect(await screen.findByText(HEARS)).toBeTruthy();
    expect(areas()).toEqual(['below']);
    expect(names()).toEqual(['Added', 'US$97']);
    expect(screen.getByText('These are not sent yet.')).toBeTruthy();
  });

  it.each([
    ['alerts are paused', { muteAll: true }],
    ['the name is off', { mutedSymbols: ['NVDA'] }],
    ['its alerts are switched off', { portfolioMovementAlerts: false, levelAlerts: false }],
  ])('promises nothing when %s', async (_why, preferences) => {
    await open(<Book kind="portfolio" level={97} />, preferences);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.queryByText(HEARS)).toBeNull();
    expect(asked).not.toHaveBeenCalled();
  });

  it('shades the level alone when only the important ones are chosen, and says the moves are not sent', async () => {
    await open(<Book kind="portfolio" level={97} />, { alertMode: 'quiet' });
    expect(await screen.findByText(HEARS)).toBeTruthy();
    expect(areas()).toEqual(['below']);
    expect(names()).toEqual(['Bought', 'US$97']);
    expect(screen.getByText('You chose only the important ones, so these are not sent.')).toBeTruthy();
  });

  it('skips a move that has come up already, and shades the next one that can', async () => {
    await open(<Book kind="portfolio" />, {}, { NVDA: [{ step: 5, recent: true }] });
    expect(await screen.findByText(HEARS)).toBeTruthy();
    expect(names()).toEqual(['+10%', 'Bought', '-5%']);
    expect(screen.getByText('Already used: +5%.')).toBeTruthy();
  });

  it('leaves out a smaller size while a bigger one the same way is under 30 days old, in its own words', async () => {
    await open(<Book kind="portfolio" />, {}, { NVDA: [{ step: 10, recent: true }] });
    expect(await screen.findByText(HEARS)).toBeTruthy();
    // The next one up is +15%, too far away to draw. The other way is untouched.
    expect(names()).toEqual(['Bought', '-5%']);
    expect(areas()).toEqual(['below']);
    expect(screen.getByText('Already used: +10%.')).toBeTruthy();
    expect(screen.getByText('Held back for now: +5%.')).toBeTruthy();
  });

  it('shades the smaller size again once the bigger one is older than that', async () => {
    await open(<Book kind="portfolio" />, {}, { NVDA: [{ step: 10, recent: false }] });
    expect(await screen.findByText(HEARS)).toBeTruthy();
    expect(names()).toEqual(['+5%', 'Bought', '-5%']);
    expect(screen.queryByText(/Held back/)).toBeNull();
  });

  it('promises no move when every size has come up, or when that could not be read', async () => {
    await open(<Book kind="portfolio" />, {}, { NVDA: [5, 10, 15, 20, -5, -10, -15, -20].map((step) => ({ step, recent: false })) });
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.queryByText(HEARS)).toBeNull();
    cleanup();
    await open(<Book kind="portfolio" />, {}, null);
    expect(screen.getByText('Which of these have already come up could not be read, so none is drawn.')).toBeTruthy();
    expect(screen.queryByText(HEARS)).toBeNull();
    expect(asked).not.toHaveBeenCalled();
  });

  it('says US$ in every price on the sheet, with the whole price in the row when the margin says Level', async () => {
    await open(<Book kind="portfolio" level={97.5} />);
    expect(await screen.findByText(HEARS)).toBeTruthy();
    expect(names()).toContain('Level');
    expect(screen.getByText(/^US\$97\.50/)).toBeTruthy();
    const sheet = screen.getByRole('dialog');
    const said = [sheet.textContent ?? '', ...[...sheet.querySelectorAll('[aria-label]')].map((each) => each.getAttribute('aria-label') ?? '')];
    expect(said.filter((words) => /(?<!US)\$\s?\d/.test(words))).toEqual([]);
  });

  it('says so when prices could not be read', async () => {
    asked.mockResolvedValue(null);
    await open(<Book kind="portfolio" />);
    expect(await screen.findByText('Prices could not be read just now, so no chart is drawn.')).toBeTruthy();
    expect(screen.queryByText(HEARS)).toBeNull();
  });

  it("keeps the sizes and their heading in the chart's own card, and the source under it", async () => {
    await open(<Book kind="portfolio" />);
    expect(await screen.findByText(HEARS)).toBeTruthy();
    const card = document.querySelector<HTMLElement>('[data-alert-card]')!;
    expect(within(card).getByText('Moves since you bought')).toBeTruthy();
    const sizes = within(card).getByRole('list', { name: /Move sizes for NVDA/ });
    expect(within(sizes).getAllByRole('listitem').map((size) => size.textContent)).toEqual(['5%', '10%', '15%', '20%']);
    // One card: nothing between it and the sizes has a border or a background of its own.
    for (let box = sizes.parentElement!; box !== card; box = box.parentElement!) expect(box.className).not.toMatch(/border|bg-|terminal-panel/);
    expect(card.textContent).not.toContain('Yahoo Finance');
    expect(screen.getAllByText('Moves since you bought')).toHaveLength(1);
  });

  it.each([
    ['prices could not be read', {}, true],
    ['alerts are paused', { muteAll: true }, false],
  ])('keeps the sizes on the sheet, in the same words, when %s', async (_why, preferences, unread) => {
    if (unread) asked.mockResolvedValue(null);
    await open(<Book kind="portfolio" />, preferences);
    if (unread) expect(await screen.findByText('Prices could not be read just now, so no chart is drawn.')).toBeTruthy();
    expect(document.querySelector('[data-alert-card]')).toBeNull();
    expect(screen.getByText('Moves since you bought')).toBeTruthy();
    expect(within(screen.getByRole('list', { name: /Move sizes for NVDA/ })).getAllByRole('listitem')).toHaveLength(4);
  });

  it('says so when what was paid is not known', async () => {
    await open(<Book kind="portfolio" startPrice={null} />);
    expect(await screen.findByText('What you paid is not known, so its moves are not drawn.')).toBeTruthy();
    expect(asked).not.toHaveBeenCalled();
  });
});
