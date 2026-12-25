// @vitest-environment jsdom
/**
 * /trading on the kit's own pieces for two things learn-live-trading-v3.html draws: the note under Off
 * ("0 of 7 gates met", HeadlineFigure `note`) and the muted pill for Not met, Inactive and Sample (Tag kind
 * "muted", K2), in place of the page's own copies made before the kit had them.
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

describe('/trading on the kit note and muted tag', () => {
  it('says "0 of 7 gates met" as the figure\'s small note, over seven steps', async () => {
    render(await TradingPage());
    const note = screen.getByText('0 of 7 gates met');
    expect(note.className).toContain('text-xs');
    expect(note.className).toContain('text-ink-3');
    expect(document.querySelectorAll('[data-gate-steps] > span')).toHaveLength(7);
  });

  it('draws a gate\'s Not met as the kit\'s muted tag, in the sheet it opens', async () => {
    const muted = kitMuted();
    render(await TradingPage());
    fireEvent.click(screen.getByRole('button', { name: /^Risk limits set/ }));
    expect(within(screen.getByRole('dialog')).getByText('Not met').className).toBe(muted);
  });

  it('draws the switches\' Inactive as the kit\'s muted tag', async () => {
    const muted = kitMuted();
    render(await TradingPage());
    fireEvent.click(screen.getByRole('button', { name: /^Safety switches Display only/ }));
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
