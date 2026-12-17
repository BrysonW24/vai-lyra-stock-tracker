// @vitest-environment jsdom
/** The list is in priority order, so the row's main number is the priority; likeness is named beside it; an unassigned type is said once. */
import { cleanup, render, screen } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean }) => <a href={href} {...rest}>{children}</a>,
}));

import { EmergingWinnerView } from '@/components/emerging-winner/EmergingWinnerView';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';
import type { EmergingWinnerQueue } from '@/lib/emerging-winner/types';

afterEach(cleanup);

const UNTYPED = 'Unclassified (learned archetype model not yet trained)';
const base = DEMO_QUEUE.queue[0];
const row = (symbol: string, priority: number, similarity: number) => ({ ...base, symbol, priority_score: priority, winner_similarity: similarity, archetype: UNTYPED, surfaced: true });
const queue: EmergingWinnerQueue = {
  ...DEMO_QUEUE, demo: false, generated_at: '2026-12-01T20:00:00Z', engine_version: 'ew-test',
  queue: [row('PNFP', 47.8, 59.5), row('QNT', 37.8, 54.1), row('MAIR', 35.9, 34.9)],
};

describe('Rising names ranking', () => {
  it('shows the priority it is ranked by as the main number, with likeness named beside it, in the order given', () => {
    const { container } = render(<EmergingWinnerView queue={queue} />);
    const text = container.textContent ?? '';
    expect(text.indexOf('PNFP')).toBeLessThan(text.indexOf('QNT'));
    expect(text).toMatch(/PNFP[\s\S]*?48[\s\S]*?priority[\s\S]*?likeness 60/);
    expect(text).toMatch(/MAIR[\s\S]*?36[\s\S]*?priority[\s\S]*?likeness 35/);
    expect(screen.getByText(/Ranked by priority: how close the name is to past winners/)).toBeTruthy();
  });
  it('says an unassigned type once, not on every row', () => {
    const { container } = render(<EmergingWinnerView queue={queue} />);
    expect(container.textContent).not.toContain('Unclassified');
    expect(screen.getAllByText(/not sorted into types yet/)).toHaveLength(1);
  });
});
