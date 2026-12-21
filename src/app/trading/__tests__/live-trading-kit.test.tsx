// @vitest-environment jsdom
/**
 * /trading on the kit's own pieces for two things learn-live-trading.html draws: the hero's `.sub` line
 * under Off ("0 of 7 gates met", HeadlineFigure `sub`, K1) and the `.tag.mut` pill for Not met, Inactive
 * and Sample (Tag kind "muted", K2), in place of the page's own copies made before the kit had them.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Tag } from '@/components/ScreenKit';

vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({}) }));
vi.mock('@/lib/local-day-server', () => ({ savedZone: async () => 'Australia/Sydney' }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

import TradingPage from '@/app/trading/page';

/** The class the kit's muted Tag draws, so the page can never drift from it. */
function kitMuted(): string {
  const { container, unmount } = render(<Tag kind="muted">x</Tag>);
  const cls = (container.firstChild as HTMLElement).className;
  unmount();
  return cls;
}

describe('/trading on the kit sub line and muted tag', () => {
  it('says "0 of 7 gates met" as the figure\'s sub line: 16px at 600 in ink-2, not the 12px note', async () => {
    render(await TradingPage());
    const sub = screen.getByText('0 of 7 gates met');
    expect(sub.className).toContain('text-body');
    expect(sub.className).toContain('font-semibold');
    expect(sub.className).toContain('text-ink-2');
    expect(sub.className).not.toContain('text-xs');
  });

  it('draws the gates\' Not met as the kit\'s muted tag', async () => {
    const muted = kitMuted();
    render(await TradingPage());
    const notMet = screen.getAllByText('Not met');
    expect(notMet).toHaveLength(7);
    for (const tag of notMet) expect(tag.className).toBe(muted);
  });

  it('draws the switches\' Inactive as the kit\'s muted tag', async () => {
    const muted = kitMuted();
    render(await TradingPage());
    fireEvent.click(screen.getByRole('button', { name: /Safety switches/ }));
    const inactive = within(screen.getByRole('dialog')).getAllByText('Inactive');
    expect(inactive).toHaveLength(6);
    for (const tag of inactive) expect(tag.className).toBe(muted);
  });

  it('draws the example order\'s Sample as the kit\'s muted tag', async () => {
    const muted = kitMuted();
    render(await TradingPage());
    fireEvent.click(screen.getByRole('button', { name: /Example blocked order/ }));
    expect(within(screen.getByRole('dialog')).getByText('Sample').className).toBe(muted);
  });
});
