/** /trading is a hardcoded order and book - it has to say so before it shows any figure. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({}) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/trading/TradingReadiness', () => ({ TradingReadiness: () => <div>readiness-panel</div> }));

import TradingPage from '@/app/trading/page';

describe('/trading', () => {
  it('labels itself a demo above the figures', async () => {
    const html = renderToStaticMarkup(await TradingPage());
    expect(html).toContain('Demo - not your account');
    expect(html.indexOf('Demo - not your account')).toBeLessThan(html.indexOf('readiness-panel'));
  });
});
