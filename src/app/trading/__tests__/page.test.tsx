// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({}) }));
vi.mock('@/lib/local-day-server', () => ({ savedZone: async () => 'Australia/Sydney' }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

import TradingPage from '@/app/trading/page';

describe('/trading', () => {
  it('labels the sample safety switches before any account details and offers no way to turn one on', async () => {
    render(await TradingPage());
    fireEvent.click(screen.getByRole('button', { name: /^Safety switches Display only/ }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Display only');
    expect(dialog.textContent!.indexOf('example account')).toBeLessThan(dialog.textContent!.indexOf('Global'));
    fireEvent.click(within(dialog).getByText('Show all 11'));
    expect(within(dialog).getAllByText('Inactive')).toHaveLength(11);
    expect(within(dialog).queryByRole('switch')).toBeNull();
    expect(within(dialog).queryByRole('checkbox')).toBeNull();
  });
});
