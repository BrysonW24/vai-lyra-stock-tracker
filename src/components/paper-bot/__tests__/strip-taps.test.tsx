// @vitest-environment jsdom
/** The Paper Bot strip's buttons keep their 44px height on a wide screen as on a phone. */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

import { PaperBotStrip } from '../PaperBotStrip';
import type { PaperAccountSummary } from '@/lib/trading/paper-account-store';

afterEach(cleanup);

const base = { fillCount: 0, openPositions: 0, totalInvested: 0, marketValue: 0, unrealisedPnl: 0, unrealisedPnlPct: 0 } as unknown as PaperAccountSummary;

describe('the Paper Bot strip taps', () => {
  it.each([
    ['Start your first trade', base],
    ['Open Bot', { ...base, fillCount: 3, openPositions: 1, equity: 5000, closedTrades: 0, winRate: null } as unknown as PaperAccountSummary],
  ])('%s is 44px tall at every width', (name, account) => {
    render(<PaperBotStrip account={account} />);
    const classes = screen.getByRole('link', { name: new RegExp(name) }).className.split(/\s+/);
    expect(classes).toContain('min-h-[44px]');
    expect(classes).not.toContain('sm:min-h-0');
  });
});
