// @vitest-environment jsdom
/** /settings/rules: the eight fixed values, read-only, in two cards (account-strategy-rules.html). */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';

vi.mock('@/lib/data', () => ({ getDashboardData: async () => demoDashboardData }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/settings/rules' }));
afterEach(cleanup);

describe('/settings/rules', () => {
  it('shows all eight values, in two cards, with a way back and one link to how the score works', async () => {
    const page = await import('@/app/settings/rules/page');
    render(<>{await page.default()}</>);
    expect(screen.getByRole('heading', { level: 1, name: 'Strategy rules' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/account/advanced');
    const levels = screen.getByRole('region', { name: 'Score levels' });
    expect(within(levels).getByText('Strong setup').closest('li')?.textContent).toContain(String(demoDashboardData.thresholds.alert));
    expect(within(levels).getByText('Worth watching').closest('li')?.textContent).toContain(String(demoDashboardData.thresholds.watchlist));
    expect(within(levels).getByText('Counts as a change').closest('li')?.textContent).toContain(`${demoDashboardData.thresholds.signalChange} points`);
    const reads = screen.getByRole('region', { name: 'What the score reads' });
    for (const [name, value] of [['RSI period', '14'], ['MACD', '12 / 26 / 9'], ['Moving averages', '20 / 50 / 200'], ['Volume minimum', '0.8x']]) {
      expect(within(reads).getByText(name).closest('li')?.textContent).toContain(value);
    }
    expect(within(reads).getByText('Timeframe')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'How the score works' }).getAttribute('href')).toContain('/account/how-it-works#');
  });
});
