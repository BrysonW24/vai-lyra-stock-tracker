// @vitest-environment jsdom
/** The two Home pieces from mockup revision 3: the mover pair and the offer card. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MoverPair, OfferCard, type Mover } from '@/components/ScreenKitCards';

afterEach(cleanup);

const UP: Mover[] = [
  { symbol: 'AVGO', move: '+8.7%', tone: 'up', company: 'Broadcom Inc.', group: 'Chips', href: '/tickers/AVGO' },
  { symbol: 'AFRM', move: '+7.3%', tone: 'up', company: 'Affirm Holdings', group: 'Payments', href: '/tickers/AFRM' },
];
const DOWN: Mover[] = [{ symbol: 'DELL', move: '-8.8%', tone: 'down', company: 'Dell Technologies', group: 'Hardware', href: '/tickers/DELL' }];

describe('MoverPair', () => {
  it('puts up beside down, each named, each row a 44px link to its ticker', () => {
    const { container } = render(<MoverPair up={UP} down={DOWN} />);
    expect(container.firstElementChild?.className).toContain('grid-cols-2');
    const up = screen.getByRole('list', { name: 'Up' });
    const down = screen.getByRole('list', { name: 'Down' });
    expect(within(up).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/tickers/AVGO', '/tickers/AFRM']);
    const dell = within(down).getByRole('link');
    expect(dell.className).toContain('min-h-11');
    expect(dell.textContent).toContain('Dell Technologies · Hardware');
    expect(screen.getByText('+8.7%').className).toContain('text-positive');
    expect(screen.getByText('-8.8%').className).toContain('text-negative-soft');
  });

  it('lets the one side with names take the full width, and draws nothing with none', () => {
    const { container } = render(<MoverPair up={UP} down={[]} />);
    expect(container.firstElementChild?.className).toContain('grid-cols-1');
    expect(screen.queryByRole('list', { name: 'Down' })).toBeNull();
    cleanup();
    const empty = render(<MoverPair up={[]} down={[]} />);
    expect(empty.container.innerHTML).toBe('');
  });

  it('never goes under 12px and never cuts the company line', () => {
    const { container } = render(<MoverPair up={UP} down={DOWN} />);
    expect(container.innerHTML).not.toMatch(/text-\[(10|11)px\]/);
    expect(screen.getByText('Broadcom Inc. · Chips').className).toContain('break-words');
    expect(screen.getByText('Broadcom Inc. · Chips').className).not.toContain('truncate');
  });
});

describe('OfferCard', () => {
  it('shows icon, title, one line, a wide gradient action and the small line under it', () => {
    render(<OfferCard icon={<span>T</span>} title="Get Lyra on Telegram" line="Alerts on your names" action={{ label: 'Connect Telegram', href: '/settings' }} under="Free. Two taps in Telegram." />);
    expect(screen.getByRole('region', { name: 'Get Lyra on Telegram' })).toBeTruthy();
    const go = screen.getByRole('link', { name: 'Connect Telegram' });
    expect(go.className).toContain('w-full');
    expect(go.className).toContain('lyra-brand-gradient');
    expect(screen.getByText('Free. Two taps in Telegram.').className).toContain('text-xs');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('closes on a 44px X, and goes quiet where the screen already has its gradient', () => {
    const close = vi.fn();
    const run = vi.fn();
    render(<OfferCard icon={<span>T</span>} title="Get Lyra on Telegram" line="Alerts" action={{ label: 'Connect Telegram', onClick: run }} onDismiss={close} quiet />);
    const x = screen.getByRole('button', { name: 'Close: Get Lyra on Telegram' });
    expect(x.className).toContain('h-11');
    expect(x.className).toContain('w-11');
    fireEvent.click(x);
    expect(close).toHaveBeenCalledOnce();
    const go = screen.getByRole('button', { name: 'Connect Telegram' });
    expect(go.className).not.toContain('lyra-brand-gradient');
    fireEvent.click(go);
    expect(run).toHaveBeenCalledOnce();
  });
});
