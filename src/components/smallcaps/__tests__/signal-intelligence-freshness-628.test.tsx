// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SmallCapsPage from '@/app/small-caps/page';
import { getDashboardData } from '@/lib/data';
import { demoDashboardData } from '@/lib/demo-data';

vi.mock('@/lib/data', () => ({ getDashboardData: vi.fn() }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/smallcaps/EmergenceShortlist', () => ({ EmergenceShortlist: () => null }));
vi.mock('@/components/smallcaps/SmallCapDiscovery', () => ({ SmallCapDiscovery: () => null }));

describe('Small Caps signal sources', () => {
  afterEach(() => vi.useRealTimers());

  it.each([true, false])('only includes market momentum when the scanner row is real (sample=%s)', async (sample) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-11T01:08:00Z'));
    const signal = { ...demoDashboardData.signals[0], symbol: 'NVDA', score: 88, sample };
    vi.mocked(getDashboardData).mockResolvedValue({ ...demoDashboardData, mode: 'solo', signals: [signal] });

    render(await SmallCapsPage());

    const board = screen.getByRole('heading', { name: 'Signal intelligence' }).closest('section')!;
    expect(within(board).getByText(/Written research through June 2026/)).toBeTruthy();
    expect(within(board).getByText(sample ? /No market momentum signals/ : /1 signals use market momentum/)).toBeTruthy();
    expect(board.textContent).toContain('2026-06-');
    expect(board.textContent).not.toMatch(/right now|agree today/);

    const calculation = within(board).getByText('Calculation time').closest('details')!;
    expect(calculation.open).toBe(false);
    expect(calculation.querySelector('time')?.dateTime).toBe('2026-12-11T01:08:00.000Z');
  });
});
