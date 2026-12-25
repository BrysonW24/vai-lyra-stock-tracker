// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HoldingUpCard } from '@/components/market/HoldingUpCard';
import { MarketPage } from '@/components/market/MarketPages';
import { ThemeRadar } from '@/components/themes/ThemeRadar';
import type { TurningRead } from '@/lib/market/turning-read';
import { getThemes } from '@/lib/world-radar';
import type { DashboardData } from '@/types/scanner';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/themes', useSearchParams: () => new URLSearchParams() }));
afterEach(cleanup);

const OK: TurningRead = {
  status: 'ok', holding: null,
  turning: { asOf: '2026-12-23', themes: [{ theme: 'cybersecurity', companies: 11, counted: 11, points: [{ on: '2026-12-16', ahead: -9, week: 1 }, { on: '2026-12-23', ahead: -7, week: 5 }] }] },
};
const draw = (turning?: TurningRead) => render(<ThemeRadar themes={getThemes()} turning={turning} source={<p>Lyra research</p>} />);
const press = () => fireEvent.click(screen.getByRole('radio', { name: 'Turning' }));

describe('the Turning view on Themes', () => {
  it('opens on the list, and Turning takes its place', () => {
    draw(OK);
    expect(screen.queryByText('Behind but turning up: Cyber.')).toBeNull();
    expect(screen.getByText('Lyra research')).toBeTruthy();
    press();
    expect(screen.getByText('Behind but turning up: Cyber.')).toBeTruthy();
    expect(screen.queryByText('Newest capital news')).toBeNull();
    expect(screen.queryByText('Lyra research')).toBeNull(); // the chart's own source line speaks for it
    expect(document.querySelectorAll('[data-theme-dot]')).toHaveLength(1);
  });

  it('is not offered with no database, says when there are no figures yet, and when they could not be read', () => {
    draw({ status: 'none' });
    expect(screen.queryByRole('radio', { name: 'Turning' })).toBeNull();
    for (const waiting of [{ status: 'waiting' }, { status: 'ok', holding: null, turning: null }] as const) {
      cleanup();
      draw(waiting);
      press();
      expect(screen.getByText('No figures yet.')).toBeTruthy();
    }
    cleanup();
    draw({ status: 'failed' });
    press();
    expect(screen.getByText("Lyra could not read the themes' prices.")).toBeTruthy();
    expect(document.querySelector('[data-theme-dot]')).toBeNull();
  });
});

describe('How many are holding up', () => {
  it('has its place on the market page: none with no database, no figures yet before the first evening', () => {
    const page = (status: 'none' | 'waiting' | 'failed') => render(<MarketPage read="none" data={{} as DashboardData} turning={{ status }} />);
    page('none');
    expect(screen.queryByRole('region', { name: 'How many are holding up' })).toBeNull();
    cleanup();
    page('waiting');
    expect(screen.getByRole('region', { name: 'How many are holding up' }).textContent).toContain('No figures yet.');
    cleanup();
    page('failed');
    expect(screen.getByText('How many are holding up could not be read')).toBeTruthy();
    expect(screen.getByText('Ahead or behind, and turning could not be read')).toBeTruthy();
    expect(screen.queryByText('No figures yet.')).toBeNull();
  });

  it('shows the count beside three weeks ago, and changes its span', () => {
    render(<HoldingUpCard holding={{ names: 99, days: [['2026-01-05', 30, 97], ['2026-12-02', 77, 97], ['2026-12-23', 58, 97]] }} />);
    expect(screen.getByText('58 of 97')).toBeTruthy();
    expect(screen.getByText('Three weeks ago: 77 of 97')).toBeTruthy();
    expect(screen.getByText('2 names have too few closes to count.')).toBeTruthy();
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('2 Dec to 23 Dec');
    fireEvent.click(screen.getByRole('radio', { name: '1Y' }));
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('5 Jan to 23 Dec: from 31% to 60%');
  });
});
