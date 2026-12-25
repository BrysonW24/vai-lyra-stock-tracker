// @vitest-environment jsdom
/** The two Home pieces from mockup revision 3: the mover pair and the offer card. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Bell, Briefcase, Eye, PenLine } from 'lucide-react';
import { GitHubMark } from '@/components/GitHubMark';
import { IconTile, TickerRow } from '@/components/ScreenKit';
import { AnswerCard, FlowSteps, IssueCard, LessonCard, LessonDots, LineChart, MessagePreview, MoverPair, NextSteps, OfferCard, StatTiles, StatusCard, TickerHead, WhoCard, WinCard, type Mover } from '@/components/ScreenKitCards';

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

  it('starts with its words when it is given no icon, with no empty space held for one', () => {
    render(<OfferCard title="Tell us what to change" line="A feature, a change or a bug" />);
    const head = screen.getByRole('region', { name: 'Tell us what to change' }).firstElementChild as HTMLElement;
    expect(head.children).toHaveLength(1);
    expect(head.textContent).toBe('Tell us what to changeA feature, a change or a bug');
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

  it('as home.html rev 3 draws it, in pixels: 16px inside, 12px between, a 16px title at 650 and a 14px line on 1.4, the X in ink-2', () => {
    render(<OfferCard icon={<span>T</span>} title="Get Lyra on Telegram" line="Alerts" action={{ label: 'Connect Telegram', href: '/settings' }} under="Free. Two taps in Telegram." onDismiss={vi.fn()} />);
    const card = screen.getByRole('region', { name: 'Get Lyra on Telegram' });
    expect(card.className).toBe('terminal-panel grid gap-[12px] rounded-card p-[16px]');
    expect(card.firstElementChild?.className).toBe('flex gap-[12px] items-start');
    expect(screen.getByText('Get Lyra on Telegram').className).toBe('text-body font-[650] leading-[1.4] text-ink');
    expect(screen.getByText('Alerts').className).toBe('text-sub text-ink-2 leading-[1.4]');
    expect(screen.getByText('Free. Two taps in Telegram.').className).toBe('text-center text-xs text-ink-3');
    const x = screen.getByRole('button', { name: 'Close: Get Lyra on Telegram' });
    expect(x.className).toContain('-mr-[12px] -mt-[10px]');
    expect(x.className).toContain('rounded-control');
    expect(x.className).toContain('text-ink-2');
    expect(x.className).not.toContain('rounded-full');
  });

  it("draws telegram-connect.html's larger head: 20px bold title, the icon centred, the line 2px lower, the X in ink-3", () => {
    render(<OfferCard large icon={<span>T</span>} title="Get Lyra on Telegram" line="Alerts" action={{ label: 'Connect Telegram', href: '/settings' }} onDismiss={vi.fn()} />);
    const card = screen.getByRole('region', { name: 'Get Lyra on Telegram' });
    expect(card.firstElementChild?.className).toBe('flex gap-[12px] items-center');
    expect(screen.getByText('Get Lyra on Telegram').className).toBe('text-title font-bold leading-[1.15] text-ink');
    expect(screen.getByText('Alerts').className).toBe('text-sub text-ink-2 mt-[2px]');
    expect(screen.getByRole('button', { name: 'Close: Get Lyra on Telegram' }).className).toContain('text-ink-3');
  });

  it('puts a sample message on the well between the words and the button (11)', () => {
    render(
      <OfferCard
        large
        icon={<span>T</span>}
        title="Get Lyra on Telegram"
        line="Alerts on your names"
        preview={
          <MessagePreview>
            <b>Fell below your level</b>
            {'\nExample company · chips'}
          </MessagePreview>
        }
        action={{ label: 'Connect Telegram', href: '/settings' }}
      />,
    );
    const peek = screen.getByRole('group', { name: 'Example message' });
    expect(peek.className).toBe('rounded-control bg-well p-[12px]');
    const bubble = peek.firstElementChild as HTMLElement;
    expect(bubble.className).toContain('w-fit max-w-full whitespace-pre-line rounded-[14px] rounded-bl-[4px] bg-panel px-[11px] py-[8px] text-sub leading-[1.35]');
    expect(peek.parentElement?.nextElementSibling?.textContent).toBe('Connect Telegram');
  });

  it('keeps a preview a screen builds itself as it is, with no second well', () => {
    render(<OfferCard icon={<span>T</span>} title="Get Lyra on Telegram" line="Alerts" preview={<p>own sample</p>} action={{ label: 'Connect Telegram', href: '/settings' }} under={<span>Free.</span>} />);
    expect(screen.getByText('own sample').parentElement?.className).toBe('');
    expect(screen.getByText('Free.').parentElement?.className).toBe('text-center text-xs text-ink-3');
  });

  it('says one thing with no button and no X, as "Telegram is unavailable here" (12)', () => {
    render(<OfferCard large icon={<span>T</span>} title="Telegram is unavailable here" line="Nothing to do on your side" />);
    expect(screen.getByRole('region', { name: 'Telegram is unavailable here' }).children).toHaveLength(1);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('StatusCard, what is on (13)', () => {
  it('large draws telegram-connect.html: the icon, a 20px title and a line, rows with their value, lines between rows only, and Manage at the foot', () => {
    render(
      <StatusCard
        large
        icon={<span>T</span>}
        title="Telegram is on"
        line="This is what reaches you."
        rows={[
          { name: 'Alerts on your names', second: 'Your levels and holdings', value: 'On' },
          { name: 'Daily summary', value: 'On' },
        ]}
        link={{ label: 'Manage', href: '/account/notifications' }}
      />,
    );
    const card = screen.getByRole('region', { name: 'Telegram is on' });
    expect(card.className).toBe('terminal-panel rounded-card');
    expect(screen.getByText('Telegram is on').className).toBe('text-title font-bold leading-[1.15] text-ink');
    expect(screen.getByText('This is what reaches you.').className).toBe('text-sub text-ink-2 mt-[2px]');
    expect(screen.getByRole('list').className).toBe('');
    const rows = screen.getAllByRole('listitem');
    expect(rows[0].className).toBe('flex min-h-[52px] items-center gap-[12px] border-t border-line px-[16px] first:border-t-0');
    expect(screen.getByText('Your levels and holdings').className).toBe('block truncate text-xs text-ink-3');
    // A row's name is never cut: at 320 "Alerts on your names" takes a second line beside a long value.
    expect(screen.getByText('Alerts on your names').className).not.toContain('truncate');
    expect(screen.getByText('Alerts on your names').className).toContain('break-words');
    expect(screen.getAllByText('On')[0].className).toBe('shrink-0 text-right text-body font-semibold text-ink');
    const manage = screen.getByRole('link', { name: 'Manage' });
    expect(manage.className).toBe('inline-flex min-h-11 items-center text-body font-semibold text-blue-info hover:underline');
    expect(manage.parentElement?.className).toBe('p-[16px]');
  });

  it('draws no list when nothing is listed, and a button when Manage opens a sheet', () => {
    const open = vi.fn();
    render(<StatusCard large icon={<span>P</span>} title="This phone is on" line="Alerts and summaries arrive here." link={{ label: 'Manage', onClick: open }} />);
    expect(screen.queryByRole('list')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Manage' }));
    expect(open).toHaveBeenCalledOnce();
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
  it("by default draws home.html's Telegram, connected: icon at the top, 16px title at 650, a line under the head, Manage as the last row", () => {
    render(
      <StatusCard
        icon={<span>T</span>}
        title="Telegram is on"
        line="Next summary Tue, 8:30am"
        rows={[{ name: 'Alerts on your names', second: 'Your levels and holdings', value: 'On' }]}
        link={{ label: 'Manage', href: '/account/notifications' }}
      />,
    );
    const card = screen.getByRole('region', { name: 'Telegram is on' });
    expect(card.firstElementChild?.className).toBe('flex gap-[12px] p-[16px] items-start');
    expect(screen.getByText('Telegram is on').className).toBe('text-body font-[650] leading-[1.4] text-ink');
    expect(screen.getByText('Next summary Tue, 8:30am').className).toBe('text-sub text-ink-2 leading-[1.4]');
    expect(screen.getByRole('list').className).toBe('border-t border-line');
    const manage = screen.getByRole('link', { name: 'Manage' });
    // The kit rows' hover (panel), rounded to the card's foot (14px less its 1px border), not clipped,
    // so the hover keeps the round corners and the focus ring still shows.
    expect(manage.className).toBe('flex min-h-[52px] w-full items-center gap-[12px] rounded-b-[13px] px-[16px] text-left transition hover:bg-panel');
    expect(manage.closest('section')?.className).not.toContain('overflow-hidden');
    expect(manage.firstElementChild?.className).toBe('min-w-0 flex-1 truncate text-body font-semibold text-ink');
    expect(manage.querySelector('svg')?.getAttribute('class')).toContain('text-ink-3');
    expect(manage.closest('li')?.previousElementSibling?.textContent).toContain('Alerts on your names');
    expect(card.lastElementChild?.tagName).toBe('UL');
  });

  it('keeps Manage as a row, opening a sheet, when there are no rows; link.row moves it either way', () => {
    const open = vi.fn();
    const { unmount } = render(<StatusCard icon={<span>P</span>} title="This phone is on" line="Alerts arrive here." link={{ label: 'Manage', onClick: open }} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Manage' }));
    expect(open).toHaveBeenCalledOnce();
    unmount();
    render(<StatusCard large icon={<span>T</span>} title="Telegram is on" line="Alerts" link={{ label: 'Manage', href: '/account/notifications', row: true }} />);
    expect(screen.getByRole('link', { name: 'Manage' }).closest('li')).toBeTruthy();
  });
});

describe('StatTiles', () => {
  it('names each figure, and colours only a gain or a loss', () => {
    render(<StatTiles tiles={[{ label: 'If it hits the target', figure: '+$400', second: '4.0% of cash', tone: 'up' }, { label: 'If it hits the stop', figure: '-$160', tone: 'down' }, { label: 'Open', figure: '2' }]} />);
    const tile = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!;
    // Read in this order: what it is, the figure, then the small line where there is one.
    expect([...tile('If it hits the target').children].map((part) => part.textContent)).toEqual(['If it hits the target', '+$400', '4.0% of cash']);
    expect([...tile('Open').children].map((part) => part.textContent)).toEqual(['Open', '2']);
    expect(screen.getByText('+$400').className).toContain('text-positive');
    expect(screen.getByText('-$160').className).toContain('text-negative-soft');
    expect(screen.getByText('2').className).not.toMatch(/positive|negative/);
  });
});

describe('the feedback pieces, as feedback.html draws them', () => {
  const steps = [
    { icon: PenLine, title: 'Write it', says: 'Show the price before the market opens' },
    { icon: Eye, title: 'See what will be public', picture: <IssueCard compact title="Show the price" /> },
    { icon: GitHubMark, title: 'Post it' },
  ];
  /** The joining lines: drawn, never read out, and one fewer than the steps. */
  const joins = (list: HTMLElement) => within(list).getAllByRole('listitem').flatMap((item) => [...item.children].filter((part) => part.matches('span.absolute[aria-hidden]')));

  it.each([false, true])('reads as an ordered list, and still joins up with a step left out (short: %s)', (short) => {
    const { rerender } = render(<FlowSteps short={short} label="How feedback works" steps={steps} />);
    const list = screen.getByRole('list', { name: 'How feedback works' });
    expect(list.tagName).toBe('OL');
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    expect(joins(list)).toHaveLength(2);
    // "It is read every day" ships later: the caller leaves that step out.
    rerender(<FlowSteps short={short} label="How feedback works" steps={steps.filter(({ title }) => title !== 'See what will be public')} />);
    expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual([short ? 'Write it' : 'Write itShow the price before the market opens', 'Post it']);
    expect(joins(list)).toHaveLength(1);
  });

  it('shows the words exactly as typed, with where they came from and every label', () => {
    const words = 'First line\n\n  <b>not bold</b> &amp; @someone `code`';
    render(<IssueCard title="Idea: first line" words={words} footer="Sent from the feedback box." labels={['enhancement', 'beta']} />);
    const card = screen.getByRole('group', { name: 'What goes on GitHub' });
    const typed = within(card).getByRole('group', { name: 'The words' });
    expect(typed.textContent).toBe(words);
    expect(typed.children).toHaveLength(0);
    expect(typed.tabIndex).toBe(0);
    for (const text of ['Idea: first line', 'Sent from the feedback box.', 'enhancement', 'beta']) expect(within(card).getByText(text)).toBeTruthy();
  });

  it('shows only its own line before anything is written, never half a post', () => {
    render(<IssueCard title="" words="" footer="Sent from the feedback box." labels={['beta']} />);
    expect(screen.getByRole('group', { name: 'What goes on GitHub' }).textContent).toBe('Your words show here first.');
  });

  it("never tints GitHub's mark, whatever group the tile is given", () => {
    const { container } = render(<><IconTile icon={GitHubMark} group="practice" row /><IconTile icon={Eye} group="practice" row /></>);
    const [github, eye] = container.children;
    expect(github.className).toContain('bg-ink text-panel');
    expect(github.className).not.toContain('accent');
    expect(eye.className).toContain('bg-accent-tint');
  });

  it("draws GitHub's mark at 24px in the full steps and 20px in the short row, beside 20px icons", () => {
    const drawn = (short: boolean) => {
      const { container, unmount } = render(<FlowSteps short={short} label="How" steps={[{ icon: PenLine, title: 'Write it' }, { icon: GitHubMark, title: 'Post it' }]} />);
      const sizes = [...container.querySelectorAll('svg')].map((icon) => icon.getAttribute('width'));
      unmount();
      return sizes;
    };
    expect(drawn(false)).toEqual(['20', '24']);
    expect(drawn(true)).toEqual(['20', '20']);
  });

  it("names GitHub's mark only where no words beside it do", () => {
    const { container } = render(<><GitHubMark /><GitHubMark aria-label="GitHub" /></>);
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getAllByRole('img').map((mark) => mark.getAttribute('aria-label'))).toEqual(['GitHub']);
  });
});
