// @vitest-environment jsdom
/**
 * The last short links and small text on /smart-money and /tickers keep the floor: nothing under
 * 12px, every link and button 44px on a phone and with touch and at least 28px with a mouse on a
 * laptop. Looks only: what each one opens, copies or saves is unchanged.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

import { SmartMoneyCard } from '@/components/SmartMoneyCard';
import { SMART_MONEY } from '@/lib/smart-money';
import { PineExportButton } from '@/components/PineExportButton';
import { SaveButton } from '@/components/research/SaveButton';
import { OutcomeHistoryPanel } from '@/components/tickers/OutcomeHistoryPanel';
import { FundamentalsPanel } from '@/components/tickers/TickerFundamentals';
import { mapFundamentalsRow } from '@/lib/fundamentals-live';
import { TickerNotScanned } from '@/components/TickerNotScanned';

afterEach(cleanup);

const UNDER_FLOOR = /\btext-\[(8|9|10|11)(\.5)?px\]|\btext-2xs\b/;
const under = (root: ParentNode) =>
  Array.from(root.querySelectorAll<HTMLElement>('[class]'))
    .filter((el) => UNDER_FLOOR.test(String(el.getAttribute('class'))))
    .map((el) => el.textContent);
const TOUCH_44 = ['min-h-11', 'md:min-h-7', 'md:[@media(pointer:coarse)]:min-h-11'];
const classes = (el: Element) => String(el.getAttribute('class')).split(/\s+/);

describe('/smart-money', () => {
  it('an opened row: its source links and Open link are at least 44px at every pointer', () => {
    const item = { ...SMART_MONEY[0]!, url: 'https://example.com/story' };
    const { container } = render(<SmartMoneyCard items={[item]} live />);
    fireEvent.click(container.querySelector('button.w-full')!);
    // The opened row is a DetailDrawer, portalled to document.body, so it is searched there. Found
    // without getByRole: its accessible-name walk asks jsdom for computed styles, which crash on this
    // row (resolveLengthInPixels).
    const links = Array.from(document.body.querySelectorAll<HTMLAnchorElement>('a[href]'));
    // 44px or 52px with no smaller height from 768px up.
    const tall = (a: Element) => classes(a).some((c) => c === 'min-h-11' || c === 'min-h-[52px]') && !classes(a).some((c) => /^(?:sm|md|lg|xl):min-h-/.test(c));
    const sources = links.filter((a) => a.getAttribute('href') === item.url);
    expect(sources.map((a) => a.textContent).join(' ')).toContain(item.source);
    for (const source of sources) expect(tall(source), source.textContent ?? '').toBe(true);
    const open = links.find((a) => new RegExp(`Open ${item.ticker}`).test(a.textContent ?? ''));
    expect(open).toBeTruthy();
    expect(tall(open!)).toBe(true);
  });
});

describe('/tickers parts', () => {
  it('the Pine button: 12px, 44px on touch, 28px with a mouse, and never shrunk to its text from sm up', () => {
    const { container } = render(<PineExportButton symbol="NVDA" />);
    const button = screen.getByRole('button');
    expect(classes(button)).toEqual(expect.arrayContaining(TOUCH_44));
    expect(classes(button)).not.toContain('sm:min-h-0');
    expect(under(container)).toEqual([]);
  });

  it('the Save button and the past setups panel draw at 12px or more', () => {
    const save = render(<SaveButton symbol="NVDA" />);
    expect(under(save.container)).toEqual([]);
    save.unmount();
    const panel = render(<OutcomeHistoryPanel signalType="early_turn" signalStatus="early_turn" />);
    expect(under(panel.container)).toEqual([]);
  });

  it('the company figures: 12px hints and source, the source link a 44px tap in its sentence', () => {
    const fundamentals = mapFundamentalsRow({
      symbol: 'NVDA',
      snapshot_date: '2026-12-17',
      market_cap: 3_000_000_000_000,
      revenue_growth_yoy: 0.5,
      source_name: 'Company filings',
      source_url: 'https://example.com/filings',
    });
    expect(fundamentals).toBeTruthy();
    const { container } = render(<FundamentalsPanel symbol="NVDA" read={{ status: 'ok', fundamentals: fundamentals! }} />);
    expect(under(container)).toEqual([]);
    const link = screen.getByRole('link', { name: 'Company filings' });
    expect(classes(link)).toEqual(expect.arrayContaining(['inline-block', 'py-[calc((44px-1lh)/2)]', '-my-[calc((44px-1lh)/2)]']));
  });

  it('a name Lyra does not scan: 12px heading, each example 44px on touch and 28px with a mouse', () => {
    const { container } = render(
      <TickerNotScanned symbol="ZZZZ" scannedCount={40} listedCount={40} examples={[{ symbol: 'NVDA', companyName: 'Nvidia' }, { symbol: 'AMD', companyName: 'AMD' }] as never} />,
    );
    expect(under(container)).toEqual([]);
    for (const symbol of ['NVDA', 'AMD']) {
      const link = container.querySelector(`a[href="/tickers/${symbol}"]`)!;
      expect(classes(link)).toEqual(expect.arrayContaining(TOUCH_44));
      expect(classes(link)).not.toContain('sm:min-h-0');
    }
  });
});
