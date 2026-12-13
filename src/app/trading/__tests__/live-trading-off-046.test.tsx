/**
 * V4-046 (Lyra-comms ruling, after V4-059: a sample never names a real company). /trading is
 * "Live trading (switched off)", and its demo order is an example on a made-up ticker, never a
 * real name beside BUY. The "Demo - not your account" banner and the gates stay.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SURFACE_LABELS } from '@/lib/surfaces';

vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({}) }));
vi.mock('@/lib/local-day-server', () => ({ savedZone: async () => 'Australia/Sydney' }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

import TradingPage, { metadata } from '@/app/trading/page';

describe('live trading, switched off (V4-046)', () => {
  it('has one name in the tab and the page labels', () => {
    expect(metadata.title).toBe('Live trading (switched off)');
    expect(SURFACE_LABELS['/trading']).toBe('Live trading (switched off)');
  });

  it('shows the order as an example on a made-up ticker, keeps the demo banner and the gates', async () => {
    const html = renderToStaticMarkup(await TradingPage());
    expect(html).toContain('<h1 class="text-sm font-semibold text-ink">Live trading (switched off)</h1>');
    expect(html).toContain('data-mark="example"');
    expect(html.replace(/<[^>]*>/g, '')).toContain('Example order - a made-up ticker, not a real company');
    expect(html).toContain('An example order for EXMPL, a made-up ticker');
    expect(html).toContain('Demo - not your account');
    expect(html).toContain('was BLOCKED by');
    expect(html).not.toMatch(/NVDA|Live Bot/);
  });
});
