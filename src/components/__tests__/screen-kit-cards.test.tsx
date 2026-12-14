// @vitest-environment jsdom
/** The two Home pieces from mockup revision 3: the mover pair and the offer card. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MoverPair, OfferCard, WhoCard, type Mover } from '@/components/ScreenKitCards';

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

  it('as home.html rev 3 draws it: the move at 14px, no hover fill, 8px logo corners, and lists named apart on one page', () => {
    const { container } = render(
      <>
        <MoverPair up={UP} down={DOWN} />
        <MoverPair up={UP} down={DOWN} />
      </>,
    );
    const ups = screen.getAllByRole('list', { name: 'Up' });
    expect(ups).toHaveLength(2);
    expect(new Set(ups.map((list) => list.getAttribute('aria-labelledby'))).size).toBe(2);
    expect(screen.getAllByText('+8.7%')[0].className).toContain('text-sub');
    for (const link of screen.getAllByRole('link')) expect(link.className).not.toContain('hover:bg-');
    const logo = container.querySelector<HTMLElement>('[title="Broadcom Inc."]');
    expect(logo?.style.width).toBe('28px');
    expect(logo?.style.borderRadius).toBe('8px');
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

  it('as home.html rev 3 draws it: the small line 12px under the button, the X in ink-2 with the control corner', () => {
    render(<OfferCard icon={<span>T</span>} title="Get Lyra on Telegram" line="Alerts" action={{ label: 'Connect Telegram', href: '/settings' }} under="Free. Two taps in Telegram." onDismiss={vi.fn()} />);
    expect(screen.getByText('Free. Two taps in Telegram.').className).toContain('mt-[12px]');
    const x = screen.getByRole('button', { name: 'Close: Get Lyra on Telegram' });
    expect(x.className).toContain('rounded-control');
    expect(x.className).toContain('text-ink-2');
    expect(x.className).not.toContain('rounded-full');
  });
});

describe('WhoCard, as account-hub.html and account-profile.html draw it', () => {
  it('puts the icon in a 56px circle, the name 20px bold and the muted line under it', () => {
    render(<WhoCard avatar="🦎" name="Sam" status="Signed in" />);
    const icon = screen.getByText('🦎');
    expect(icon.className).toContain('h-[56px] w-[56px]');
    expect(icon.className).toContain('rounded-full border border-line-strong bg-well');
    expect(icon.className).toContain('text-sub');
    const name = screen.getByText('Sam');
    expect(name.className).toContain('text-title font-bold leading-[1.15] tracking-[-0.01em]');
    expect(screen.getByText('Signed in').className).toContain('text-sub text-ink-3');
    expect(icon.parentElement?.className).toContain('p-[16px]');
  });

  it("puts Profile's action beside the icon and the form under it, in the same card", () => {
    const change = vi.fn();
    const { container } = render(
      <WhoCard avatar="🦎" action={{ label: 'Change icon', onClick: change }}>
        <p>Name field</p>
      </WhoCard>,
    );
    const go = screen.getByRole('button', { name: 'Change icon' });
    expect(go.className).toContain('text-blue-info');
    expect(go.className).toContain('min-h-11');
    fireEvent.click(go);
    expect(change).toHaveBeenCalledOnce();
    expect(container.firstElementChild?.lastElementChild?.textContent).toBe('Name field');
    expect(container.textContent).not.toContain('Signed in');
  });
});
