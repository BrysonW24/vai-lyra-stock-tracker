// @vitest-environment jsdom
/** Row 426 (V4-026): the price chart opens without its drawing toolbar. Row 454 (V4-134): Solo's status is one plain line. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));

import { MetricStrip } from '@/components/MetricStrip';
import { TradingViewChart } from '@/components/TradingViewChart';
import { demoDashboardData } from '@/lib/demo-data';

afterEach(cleanup);

const sent = (el: HTMLElement) => JSON.parse(el.querySelector('script')?.textContent ?? '{}') as Record<string, unknown>;

describe('the price chart', () => {
  it('opens without the drawing toolbar, and shows it when asked', async () => {
    const { container } = render(<TradingViewChart symbol="NVDA" exchange="NASDAQ" />);
    await waitFor(() => expect(sent(container).hide_side_toolbar).toBe(true));
    const button = screen.getByRole('button', { name: 'Drawing tools' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(button);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect(sent(container).hide_side_toolbar).toBe(false));
  });

  it('keeps the compact chart bare, with no toolbar button', async () => {
    const { container } = render(<TradingViewChart symbol="NVDA" exchange="NASDAQ" compact />);
    await waitFor(() => expect(sent(container).hide_side_toolbar).toBe(true));
    expect(screen.queryByRole('button', { name: 'Drawing tools' })).toBeNull();
  });
});

describe('the Solo status tile', () => {
  it('says where the book is kept and that no alerts are sent, in one line', () => {
    const text = render(<MetricStrip data={{ ...demoDashboardData, mode: 'solo' }} soloMode />).container.textContent ?? '';
    expect(text).toContain('Saved on this device');
    expect(text).toContain('No alerts are sent from Solo');
    expect(text).not.toMatch(/No destinations collected|accountless|In-console|No background delivery/);
  });
});
