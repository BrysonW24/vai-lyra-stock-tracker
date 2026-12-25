// @vitest-environment jsdom
/** The kit's second round of row props, each asked for by a screen's lane on 24 Dec 2026. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HeadlineRow, PlainRow, TickerRow } from '@/components/ScreenKit';
import { CheckDots, HoldingTiles } from '@/components/ScreenKitCharts';
import { OpeningRow } from '@/components/ScreenKitForms';

afterEach(cleanup);

describe('TickerRow, scored on a list’s own bands', () => {
  const chip = (container: HTMLElement) => container.querySelector('span.rounded-\\[8px\\]')!;

  it('keeps the chip’s own 75 and 60 when no band is given', () => {
    const { container } = render(<ul><TickerRow symbol="NWR" score={73} /></ul>);
    expect(chip(container).className).toContain('bg-accent-tint');
  });

  it('turns green from the list’s own strong line, in the plain row and in the row that opens', () => {
    const plain = render(<ul><TickerRow symbol="NWR" score={73} strongAt={72} watchAt={58} /></ul>);
    expect(chip(plain.container).className).toContain('bg-positive-tint');
    cleanup();
    const opening = render(<ul><TickerRow symbol="NWR" score={73} sub="Example" strongAt={72} watchAt={58} opened={<p>More</p>} /></ul>);
    expect(chip(opening.container).className).toContain('bg-positive-tint');
  });

  it('turns amber from the list’s own watch line', () => {
    const { container } = render(<ul><TickerRow symbol="NWR" score={59} strongAt={72} watchAt={58} /></ul>);
    expect(chip(container).className).toContain('bg-accent-tint');
  });
});

describe('PlainRow, a note under the value and a picture before it', () => {
  it('draws the note small under the value, and keeps the second line under the name', () => {
    const { container } = render(<ul><PlainRow name="Rate decision" second="United States" value="12:30am" valueNote="Sydney" /></ul>);
    const column = container.querySelector('[data-value-column]')!;
    const [left, right] = Array.from(column.children);
    expect(left.textContent).toBe('Rate decisionUnited States');
    expect(right.textContent).toBe('12:30amSydney');
    expect(screen.getByText('Sydney').className).toContain('text-xs');
    expect(screen.getByText('Sydney').className).toContain('text-ink-3');
  });

  it('draws a picture before the value', () => {
    const { container } = render(<ul><PlainRow name="Health checks" value="4 of 5" mark={<CheckDots passed={4} total={5} />} /></ul>);
    const right = container.querySelector('[data-value-column]')!.lastElementChild!;
    expect(right.firstElementChild).not.toBeNull();
    expect(right.lastElementChild!.textContent).toBe('4 of 5');
    expect(right.firstElementChild).not.toBe(right.lastElementChild);
  });

  it('is the row it always was without them, and draws neither without a value', () => {
    const old = render(<ul><PlainRow name="Example row" value="41" second="Example line" /></ul>);
    expect(old.container.querySelector('[data-value-column]')).toBeNull();
    cleanup();
    const bare = render(<ul><PlainRow name="Example row" valueNote="Sydney" mark={<span data-testid="mark" />} /></ul>);
    expect(bare.container.querySelector('[data-value-column]')).toBeNull();
    expect(screen.queryByText('Sydney')).toBeNull();
    expect(screen.queryByTestId('mark')).toBeNull();
  });
});

describe('HeadlineRow, a figure before the arrow', () => {
  it('draws the figure with its note small under it', () => {
    const { container } = render(<ul><HeadlineRow title="An officer bought" meta="10 Dec" value="US$1.0m" valueNote="5,400 shares" href="/filings" /></ul>);
    const figure = container.querySelector('[data-headline-value]')!;
    expect(figure.textContent).toBe('US$1.0m5,400 shares');
    expect(screen.getByText('5,400 shares').className).toContain('text-xs');
    // Before the arrow: the arrow is the row's last thing.
    expect(figure.nextElementSibling?.tagName.toLowerCase()).toBe('svg');
  });

  it('draws no figure when none is given', () => {
    const { container } = render(<ul><HeadlineRow title="An officer bought" valueNote="5,400 shares" /></ul>);
    expect(container.querySelector('[data-headline-value]')).toBeNull();
    expect(screen.queryByText('5,400 shares')).toBeNull();
  });
});

describe('OpeningRow, a score and a second line that stays', () => {
  it('draws the score chip in the row’s head, before the chevron', () => {
    const { container } = render(<ul><OpeningRow name="Momentum" score={78}>Detail</OpeningRow></ul>);
    const summary = container.querySelector('summary')!;
    expect(summary.textContent).toBe('MomentumScore 78');
    expect(summary.lastElementChild!.lastElementChild!.tagName.toLowerCase()).toBe('svg');
  });

  it('draws a dash for a factor that is not scored, and no chip when no score is given', () => {
    const none = render(<ul><OpeningRow name="Momentum" score={null}>Detail</OpeningRow></ul>);
    expect(none.container.querySelector('summary')!.textContent).toBe('MomentumScore -');
    cleanup();
    const plain = render(<ul><OpeningRow name="Momentum">Detail</OpeningRow></ul>);
    expect(plain.container.querySelector('summary')!.textContent).toBe('Momentum');
  });

  it('keeps the second line while open only when asked', () => {
    render(<ul><OpeningRow name="Momentum" second="Turning up" secondStays>Detail</OpeningRow></ul>);
    expect(screen.getByText('Turning up').className).not.toContain('group-open/open:hidden');
    cleanup();
    render(<ul><OpeningRow name="Momentum" second="Turning up">Detail</OpeningRow></ul>);
    expect(screen.getByText('Turning up').className).toContain('group-open/open:hidden');
  });
});

describe('HoldingTiles, a tile that opens in place', () => {
  const tile = { symbol: 'NWR', company: 'Northwind Robotics', since: '+4.0%', sinceTone: 'up' as const, price: '$84.10', slot: 0 as const };

  it('is a button named by its symbol, and runs onOpen', () => {
    const onOpen = vi.fn();
    const { container } = render(<HoldingTiles label="Your holdings" tiles={[{ ...tile, onOpen }]} />);
    const button = container.querySelector<HTMLButtonElement>('button[data-open-holding="NWR"]')!;
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('opens in place when given both, with no link', () => {
    const { container } = render(<HoldingTiles label="Your holdings" tiles={[{ ...tile, href: '/portfolio/NWR', onOpen: () => {} }]} />);
    expect(container.querySelector('a')).toBeNull();
    expect(container.querySelector('button[data-open-holding]')).not.toBeNull();
  });

  it('is still a link with only an address', () => {
    const { container } = render(<HoldingTiles label="Your holdings" tiles={[{ ...tile, href: '/portfolio/NWR' }]} />);
    expect(container.querySelector('a')?.getAttribute('href')).toBe('/portfolio/NWR');
    expect(container.querySelector('button')).toBeNull();
  });
});
