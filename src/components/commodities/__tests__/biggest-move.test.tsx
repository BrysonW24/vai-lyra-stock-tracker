// @vitest-environment jsdom
/** The finding that leads Commodities: the material that moved most at the last recorded close. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommoditiesCard } from '@/components/CommoditiesCard';
import { BiggestMove, biggestMove } from '@/components/commodities/BiggestMove';
import type { CommodityPrice } from '@/lib/world/commodity-prices';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

afterEach(cleanup);
const card = () => document.querySelector('[data-biggest-move]');
const words = (node: Element | null) => (node?.textContent ?? '').replace(/\u00a0/g, ' ');
const close = (dayPct: number | null, session = '2026-12-23'): CommodityPrice => ({ price: 100, dayPct, session, per: 'barrel' });

describe('the biggest move at the last close', () => {
  it('is the largest move up or down, by size', () => {
    expect(biggestMove(['Gold', 'Crude oil'], { Gold: close(1), 'Crude oil': close(-2.5) })).toEqual({ name: 'Crude oil', dayPct: -2.5, session: '2026-12-23', tied: 1 });
  });

  it('leaves out a close from an earlier day and a close with no usable move', () => {
    expect(biggestMove(['Gold', 'Copper', 'Crude oil'], { Gold: close(1), Copper: close(9, '2026-12-22'), 'Crude oil': close(null) })?.name).toBe('Gold');
  });

  it('counts names tied on size, in the order given', () => {
    expect(biggestMove(['Gold', 'Copper'], { Copper: close(-2), Gold: close(2) })).toMatchObject({ name: 'Gold', tied: 2 });
  });

  it('is nothing with no prices, or when no close has a move', () => {
    expect(biggestMove(['Gold'], {})).toBeNull();
    expect(biggestMove(['Gold', 'Copper'], { Gold: close(null), Copper: close(0) })).toBeNull();
  });

  it('says the move, the material, whose price it is and the day', () => {
    render(<BiggestMove names={['Gold', 'Crude oil']} prices={{ Gold: close(1), 'Crude oil': close(-2.5) }} />);
    expect(words(card())).toContain('Biggest move since the close before');
    expect(words(card())).toContain('-2.5%');
    expect(words(card())).toContain('Crude oil · Yahoo Finance futures · Wed 23 Dec');
  });

  it('says how many more are tied', () => {
    render(<BiggestMove names={['Gold', 'Copper']} prices={{ Copper: close(-2), Gold: close(2) }} />);
    expect(words(card())).toContain('Gold and 1 more · Yahoo Finance futures');
  });
});

describe('Commodities', () => {
  it('opens on that finding, above the notice and the chips', () => {
    render(<CommoditiesCard prices={{ Gold: { price: 4545, dayPct: 1, session: '2026-12-23', per: 'troy ounce' }, 'Crude oil': { price: 58.5, dayPct: -2.5, session: '2026-12-23', per: 'barrel' } }} />);
    const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(words(card())).toContain('-2.5%');
    expect(before(card()!, screen.getByRole('status'))).toBe(true);
    expect(before(card()!, screen.getByRole('button', { name: 'Energy' }))).toBe(true);
  });

  it('draws no finding and no figure when there are no prices', () => {
    const { container } = render(<CommoditiesCard />);
    expect(card()).toBeNull();
    expect(container.textContent).not.toMatch(/[+-]\d+(\.\d+)?%/);
  });
});
