// @vitest-environment jsdom
/** /settings/rules: the eight fixed values, read-only, in two cards (account-strategy-rules-v3.html). */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';

const board = vi.hoisted(() => ({ data: null as unknown as DashboardData }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => board.data }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/settings/rules' }));
beforeEach(() => { board.data = demoDashboardData; });
afterEach(cleanup);

describe('/settings/rules', () => {
  it('shows all eight values, in two cards, with a way back and one link to how the score works', async () => {
    const page = await import('@/app/settings/rules/page');
    render(<>{await page.default()}</>);
    expect(screen.getByRole('heading', { level: 1, name: 'Strategy rules' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/account/advanced');
    const levels = screen.getByRole('region', { name: 'Score levels' });
    // account-strategy-rules-v3.html: two large figures over one scale, in place of two rows.
    expect(levels.textContent).toContain(`Worth watching${demoDashboardData.thresholds.watchlist}`);
    expect(levels.textContent).toContain(`Strong setup${demoDashboardData.thresholds.alert}`);
    expect(within(levels).getByText('Counts as a change').closest('li')?.textContent).toContain(`${demoDashboardData.thresholds.signalChange} points`);
    const reads = screen.getByRole('region', { name: 'What the score reads' });
    const fixed = within(within(reads).getByText('The fixed settings').closest('details')!);
    for (const [name, value] of [['RSI period', '14'], ['MACD', '12 / 26 / 9'], ['Moving averages', '20 / 50 / 200'], ['Volume minimum', '0.8x']]) {
      expect(fixed.getByText(name).closest('li')?.textContent).toContain(value);
    }
    expect(within(reads).getByText('Timeframe')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'How the score works' }).getAttribute('href')).toContain('/account/how-it-works#');
  });

  it('draws the levels on a scale from 0 to 100, from the same two values as the figures', async () => {
    board.data = { ...demoDashboardData, thresholds: { ...demoDashboardData.thresholds, watchlist: 55, alert: 80 } };
    const page = await import('@/app/settings/rules/page');
    render(<>{await page.default()}</>);
    const scale = screen.getByRole('img', { name: 'On a scale from 0 to 100, worth watching starts at 55 and a strong setup at 80' });
    expect([...scale.querySelectorAll<HTMLElement>('[data-part]')].map((part) => Number(part.style.flexGrow))).toEqual([55, 25, 20]);
    expect(scale.textContent).toBe('05580100');
  });

  it('leads with the five parts of the score, and keeps the fixed settings one tap down', async () => {
    const page = await import('@/app/settings/rules/page');
    render(<>{await page.default()}</>);
    const reads = screen.getByRole('region', { name: 'What the score reads' });
    const bar = within(reads).getByRole('img', { name: 'The 100 points: MACD 30, RSI 25, Price 15, Trend 15, Volume 15' });
    const shares = [...bar.querySelectorAll<HTMLElement>('[data-part]')].map((part) => Number(part.style.flexGrow));
    expect(shares).toEqual([30, 25, 15, 15, 15]);
    const keys = within(within(reads).getByRole('list', { name: 'The five parts and their most points' })).getAllByRole('listitem').map((key) => key.textContent);
    expect(keys).toEqual(['MACD30', 'RSI25', 'Price15', 'Trend15', 'Volume15']);
    const settings = within(reads).getByText('The fixed settings').closest('details')!;
    expect(settings.open).toBe(false);
    for (const raw of ['14', '12 / 26 / 9', '20 / 50 / 200', '0.8x']) expect(settings.contains(within(reads).getByText(raw))).toBe(true);
  });

  it('keeps the two cards in one centred column on a laptop, as the page it opens from', async () => {
    const page = await import('@/app/settings/rules/page');
    const { container } = render(<>{await page.default()}</>);
    const column = container.querySelector('[data-page-column]') as HTMLElement;
    expect(column.className).toContain('mx-auto');
    expect(column.className).toContain('max-w-xl');
    expect(column.contains(screen.getByRole('region', { name: 'Score levels' }))).toBe(true);
    expect(column.contains(screen.getByRole('region', { name: 'What the score reads' }))).toBe(true);
  });

  // Ruling, 21 Dec: the row names the bars of the score shown, not of the hourly scan behind the alerts.
  it.each([
    ['every score was worked out on daily bars', ['daily', 'daily', 'daily'], 'TimeframeDaily'],
    ['one name kept the scan score', ['daily', 'daily', undefined], "TimeframeDaily1 name shows the last scan's score, hourly, 3 June, 6:00 am Sydney time"],
    ['no score was worked out again', [undefined, undefined, undefined], 'TimeframeHourly'],
  ] as const)('names the timeframe of the score shown: %s', async (_, scoredOn, words) => {
    const signals = demoDashboardData.signals.slice(0, 3).map((signal, i) => ({ ...signal, score: 70, sample: false, scoredOn: scoredOn[i] }));
    board.data = { ...demoDashboardData, mode: 'supabase', latestRun: { ...demoDashboardData.latestRun, timeframe: '1h' }, signals };
    const page = await import('@/app/settings/rules/page');
    render(<>{await page.default()}</>);
    expect(screen.getByText('Timeframe').closest('li')?.textContent?.replace(/\s/g, ' ')).toBe(words);
  });
});
