// @vitest-environment jsdom
/** The two Home pieces from mockup revision 3: the mover pair and the offer card. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Bell, Briefcase } from 'lucide-react';
import { TickerRow } from '@/components/ScreenKit';
import { AnswerCard, LessonCard, LessonDots, LineChart, MoverPair, NextSteps, OfferCard, TickerHead, WhoCard, WinCard, type Mover } from '@/components/ScreenKitCards';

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

describe('the Ask answer pieces (A1-A5), as ask.html, ai-next-step-chips.html and ai-confirm-card.html draw them', () => {
  it('holds the words, the names and the chart in one card, with the Sample data tag first (A1, A2)', () => {
    const { container } = render(
      <AnswerCard sample rows={<TickerRow symbol="NVDA" company="Nvidia · Semiconductors" score={88} />} chart={<p>chart</p>}>
        <p>Three names score highest in today&apos;s scan.</p>
      </AnswerCard>,
    );
    const card = container.firstElementChild as HTMLElement;
    const [head, list, chart] = [...card.children] as HTMLElement[];
    expect(head.textContent).toBe("Sample dataThree names score highest in today's scan.");
    expect(head.className).toContain('p-[16px]');
    expect(head.className).toContain('pb-[8px]');
    expect(head.className).toContain('text-body');
    expect(within(head).getByText('Sample data').className).toContain('bg-accent-tint');
    expect(list.tagName).toBe('UL');
    expect(list.className).toContain('[&>li]:px-[16px]');
    expect(chart.className).toContain('pt-[8px]');
    cleanup();
    const plain = render(<AnswerCard><p>I can add ADBE to your watchlist.</p></AnswerCard>);
    expect((plain.container.firstElementChild?.firstElementChild as HTMLElement).className).not.toContain('pb-[8px]');
    expect(plain.container.textContent).not.toContain('Sample data');
  });

  it('draws a bare line: blue and 2.5px for an answer, its highest point at 22 and lowest at 78 of 96 (A3)', () => {
    const { container } = render(<LineChart values={[60, 70, 88]} label="NVDA score over 30 days, from 60 to 88" />);
    const chart = screen.getByRole('img', { name: 'NVDA score over 30 days, from 60 to 88' });
    expect(chart.getAttribute('viewBox')).toBe('0 0 300 96');
    expect(chart.getAttribute('class')).toContain('h-[96px]');
    const line = container.querySelector('polyline')!;
    expect(line.getAttribute('points')).toBe('0.0,78.0 150.0,58.0 300.0,22.0');
    expect(line.getAttribute('class')).toBe('stroke-blue');
    expect(line.getAttribute('stroke-width')).toBe('2.5');
    expect(line.getAttribute('stroke-linecap')).toBe('round');
    expect(container.querySelector('line')).toBeNull();
  });

  it('draws the price card line green or red by its range, with a dashed line at the level (K5 shares it)', () => {
    const { container } = render(<LineChart height={120} tone="range" values={[110, 100, 120]} level={105} label="Price" />);
    expect(container.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 320 120');
    expect(container.querySelector('polyline')?.getAttribute('class')).toBe('stroke-positive');
    const level = container.querySelector('line')!;
    expect(level.getAttribute('stroke-dasharray')).toBe('4 4');
    expect(level.getAttribute('class')).toBe('stroke-line-strong');
    expect(level.getAttribute('y1')).toBe('87.5');
    cleanup();
    const down = render(<LineChart height={120} tone="range" values={[120, 100]} label="Price" />);
    expect(down.container.querySelector('polyline')?.getAttribute('class')).toBe('stroke-negative');
    cleanup();
    expect(render(<LineChart values={[5]} label="One figure" />).container.innerHTML).toBe('');
  });

  it('tints the next steps by kind: Ask asks, Do opens the confirm card, Go is a link to a page (A4)', () => {
    const ask = vi.fn();
    const doIt = vi.fn();
    render(
      <NextSteps
        steps={[
          { kind: 'ask', label: 'Why is NVDA scoring 88?', onClick: ask },
          { kind: 'do', label: 'Alert me when NVDA moves 5%', icon: Bell, onClick: doIt },
          { kind: 'go', label: 'Open my Portfolio', icon: Briefcase, href: '/portfolio' },
        ]}
      />,
    );
    expect(screen.getByRole('list', { name: 'Next steps' }).className).toContain('gap-[8px]');
    const first = screen.getByRole('button', { name: 'Why is NVDA scoring 88?' });
    expect(first.className).toContain('bg-blue-tint text-blue-info');
    expect(first.className).toContain('min-h-11');
    expect(first.className).toContain('px-[14px]');
    expect(first.querySelector('svg')?.getAttribute('class')).toContain('lucide-sparkles');
    fireEvent.click(first);
    expect(ask).toHaveBeenCalledOnce();
    const second = screen.getByRole('button', { name: 'Alert me when NVDA moves 5%' });
    expect(second.className).toContain('bg-accent-tint text-accent');
    fireEvent.click(second);
    expect(doIt).toHaveBeenCalledOnce();
    const go = screen.getByRole('link', { name: 'Open my Portfolio' });
    expect(go.getAttribute('href')).toBe('/portfolio');
    expect(go.className).toContain('bg-positive-tint text-positive');
  });

  it("heads the confirm card with the company and its score, the word inside the chip, and no link (A5)", () => {
    const { container } = render(<TickerHead symbol="ADBE" company="Adobe · Software" score={78} />);
    expect(container.querySelector('a')).toBeNull();
    expect(container.textContent).toContain('ADBEAdobe · Software');
    const chip = [...container.querySelectorAll('span.sr-only')].find((node) => node.textContent === 'Score ')?.parentElement;
    expect(chip?.textContent).toBe('Score 78Strong');
    expect((container.firstElementChild as HTMLElement).className).toContain('gap-[12px]');
  });

  it('puts the line between plain rows on the row, so every row but the last has one', () => {
    const { container } = render(
      <ul>
        <TickerRow symbol="NVDA" score={88} />
        <TickerRow symbol="CRWD" score={81} href="/tickers/CRWD" />
      </ul>,
    );
    const rows = container.querySelectorAll('li');
    expect(rows[0].className).toContain('border-b border-line last:border-b-0');
    expect((rows[0].firstElementChild as HTMLElement).className).not.toContain('border-b');
    expect((rows[1].firstElementChild as HTMLElement).className).toContain('gap-[12px]');
  });
});

describe('the beginner walkthrough pieces (7, 8, 10), as learn-lesson.html draws them', () => {
  it('marks the current card with a 22px blue bar among 8px dots (7)', () => {
    const { container } = render(<LessonDots count={4} current={2} />);
    expect(screen.getByRole('img', { name: 'Card 2 of 4' })).toBeTruthy();
    const dots = [...(container.firstElementChild?.children ?? [])] as HTMLElement[];
    expect(dots).toHaveLength(4);
    expect(dots[1].className).toContain('w-[22px] bg-blue');
    expect(dots[0].className).toContain('h-[8px] rounded-full w-[8px] bg-line-strong');
  });

  it('draws a small label, the one big line at 20px, a picture and at most three lines (8)', () => {
    render(<LessonCard label="Managing emotions · lesson 3" line="A loss stings." lines={['One.', 'Two.', 'Three.', 'Four.']} picture={<p>picture</p>} />);
    expect(screen.getByText('Managing emotions · lesson 3').className).toContain('uppercase');
    const big = screen.getByRole('heading', { name: 'A loss stings.' });
    expect(big.className).toContain('mt-[4px] text-title font-bold leading-[1.15] tracking-[-0.01em]');
    expect(screen.getByText('picture').parentElement?.className).toBe('px-[16px] pb-[14px]');
    expect(screen.getByText('Three.').className).toBe('mb-[6px]');
    expect(screen.queryByText('Four.')).toBeNull();
  });

  it('pops the medal in once and holds it still under reduced motion, then shows the track and its bar (10)', () => {
    const { container } = render(<WinCard line="You can spot a revenge trade before you make it." track={{ label: 'Managing emotions', done: 3, of: 5 }} />);
    const medal = container.querySelector('span[aria-hidden]') as HTMLElement;
    expect(medal.className).toContain('h-[84px] w-[84px] animate-pop');
    expect(medal.className).toContain('motion-reduce:animate-none');
    expect(medal.className).toContain('bg-positive-tint text-positive');
    expect(medal.querySelector('path')?.getAttribute('d')).toBe('M5 12l5 5 9-11');
    expect(screen.getByRole('heading', { name: 'Lesson done' })).toBeTruthy();
    expect(screen.getByText('Managing emotions · 3 of 5').className).toBe('pb-[6px] text-xs leading-[1.6] text-ink-3');
    const bar = screen.getByRole('progressbar', { name: 'Managing emotions' });
    expect(bar.getAttribute('aria-valuetext')).toBe('3 of 5');
    expect((bar.firstElementChild as HTMLElement).style.width).toBe('60%');
  });
});
