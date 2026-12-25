// @vitest-environment jsdom
/** The kit's third round, asked for by the screens' lanes on 24 Dec 2026. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Action, KeyValueRow, ListCard, PlainRow } from '@/components/ScreenKit';
import { NextStepRow } from '@/components/ScreenKitCards';
import { Spark } from '@/components/ScreenKitCharts';
import { OpeningRow } from '@/components/ScreenKitForms';

afterEach(cleanup);

const classOf = (node: Element | null) => node?.getAttribute('class') ?? '';

describe('KeyValueRow, a setting and its value in a card', () => {
  it('draws the label in the second ink at the left and the value semibold at the right, 48px or taller at 16px', () => {
    const { container } = render(<ul><KeyValueRow label="Strong setup" value="75" /></ul>);
    const row = container.querySelector('li[data-key-value]')!;
    expect(row.textContent).toBe('Strong setup75');
    expect(classOf(row)).toContain('min-h-[48px]');
    expect(classOf(row)).toContain('text-[16px]');
    expect(classOf(screen.getByText('Strong setup'))).toContain('text-ink-2');
    expect(screen.getByText('75').tagName.toLowerCase()).toBe('b');
    expect(classOf(screen.getByText('75'))).toContain('font-semibold');
  });

  it('draws a small quiet second line under the label, and none when not given', () => {
    const { container } = render(<ul><KeyValueRow label="MACD" value="12 / 26 / 9" second="Fast, slow, signal" /></ul>);
    const [words] = Array.from(container.querySelector('li')!.children);
    expect(words.textContent).toBe('MACDFast, slow, signal');
    expect(classOf(screen.getByText('Fast, slow, signal'))).toContain('text-xs');
    cleanup();
    const plain = render(<ul><KeyValueRow label="MACD" value="12 / 26 / 9" /></ul>);
    expect(plain.container.querySelector('li')!.firstElementChild!.children).toHaveLength(1);
  });

  it('lets a long value wrap, never cut', () => {
    render(<ul><KeyValueRow label="Timeframe" value="Hourly, with the daily trend checked first" /></ul>);
    const value = screen.getByText('Hourly, with the daily trend checked first');
    expect(classOf(value)).toContain('break-words');
    expect(classOf(value)).not.toContain('truncate');
  });
});

describe('ListCard with its own buttons', () => {
  it('draws them inside the card, after the rows and before the note', () => {
    const { container } = render(
      <ListCard title="Still to ask" foot={['Example note.']} actions={<><Action wide>Answer 4 questions</Action><Action wide quiet>Skip for now</Action></>}>
        <PlainRow name="About you" />
      </ListCard>,
    );
    const card = container.querySelector('section')!;
    const slot = card.querySelector('[data-card-actions]')!;
    expect(Array.from(slot.querySelectorAll('button')).map((button) => button.textContent)).toEqual(['Answer 4 questions', 'Skip for now']);
    expect(slot.previousElementSibling?.tagName.toLowerCase()).toBe('ul');
    expect(slot.nextElementSibling?.textContent).toBe('Example note.');
  });

  it('has a few quiet words under its title, and none without a title to sit under', () => {
    const { container, rerender } = render(<ListCard title="Past your limit" sub="2 holdings"><PlainRow name="About you" /></ListCard>);
    expect(container.querySelector('h2')?.nextElementSibling?.textContent).toBe('2 holdings');
    rerender(<ListCard label="Past your limit" sub="2 holdings"><PlainRow name="About you" /></ListCard>);
    expect(container.textContent).toBe('About you');
  });

  it('draws no slot when no button is given', () => {
    const { container } = render(<ListCard title="Still to ask"><PlainRow name="About you" /></ListCard>);
    expect(container.querySelector('[data-card-actions]')).toBeNull();
  });
});

describe('Spark, the larger line and a start of its own', () => {
  it('is 96 by 48 as `card`, 72 wide under 360, and is not dropped there', () => {
    const { container } = render(<Spark card values={[1, 2, 3]} />);
    const look = classOf(container.querySelector('svg'));
    expect(look).toContain('w-[96px]');
    expect(look).toContain('h-[48px]');
    expect(look).toContain('max-[359px]:w-[72px]');
    expect(look).not.toContain('max-[359px]:hidden');
  });

  it('is the small row line without it, as before', () => {
    const { container } = render(<Spark values={[1, 2, 3]} />);
    const look = classOf(container.querySelector('svg'));
    expect(look).toContain('w-[44px]');
    expect(look).toContain('max-[359px]:hidden');
  });

  it('puts the dashed line at `start` and colours the line against it', () => {
    // Gain since bought: 5, then 3, then 1 percent. It began above nought and ends above it: green.
    const above = render(<Spark values={[5, 3, 1]} start={0} />);
    expect(classOf(above.container.querySelector('path'))).toContain('stroke-positive');
    // Nought is the lowest level in the picture, so its line is at the foot (4 + 92 of 100).
    expect(above.container.querySelector('line[data-start]')?.getAttribute('y1')).toBe('96.0');
    cleanup();
    const below = render(<Spark values={[-1, -2, -3]} start={0} />);
    expect(classOf(below.container.querySelector('path'))).toContain('stroke-negative');
    // Nought is the highest level in the picture, so its line is at the top.
    expect(below.container.querySelector('line[data-start]')?.getAttribute('y1')).toBe('4.0');
  });

  it('starts at the first figure when `start` is not a number', () => {
    const { container } = render(<Spark values={[2, 4, 0]} start={Number.NaN} />);
    expect(container.querySelector('line[data-start]')?.getAttribute('y1')).toBe('50.0');
  });
});

describe('OpeningRow with a score and a value', () => {
  it('lets the pair shrink, with the chip kept whole, so a long value wraps inside the card', () => {
    const { container } = render(<ul><OpeningRow name="Momentum" score={78} value="Turning up over the last three sessions">Detail</OpeningRow></ul>);
    const pair = container.querySelector('summary')!.lastElementChild!;
    expect(classOf(pair)).toContain('min-w-0');
    expect(classOf(pair)).not.toContain('shrink-0');
    expect(classOf(pair.firstElementChild)).toContain('shrink-0');
    expect(classOf(screen.getByText('Turning up over the last three sessions'))).toContain('break-words');
  });

  it('keeps the chip and the chevron from shrinking when there is no value', () => {
    const { container } = render(<ul><OpeningRow name="Momentum" score={78}>Detail</OpeningRow></ul>);
    expect(classOf(container.querySelector('summary')!.lastElementChild)).toContain('shrink-0');
  });
});

describe('NextStepRow with no Not now', () => {
  const fact = 'CBA.AX is 38% of your portfolio';
  const second = 'Your largest holding by A$9,500';

  it('reads the fact, then its detail, then the one button, and offers no Not now', () => {
    const { container } = render(<ul><NextStepRow fact={fact} second={second} action={{ label: 'Open', href: '/portfolio/CBA.AX' }} /></ul>);
    const row = container.querySelector('li')!;
    expect(row.textContent).toBe(`${fact}${second}Open`);
    expect(row.dataset.stepButton).toBe('beside');
    expect(screen.queryByText('Not now')).toBeNull();
    // One thing to tap, and it is the row's last child, so it sits at the right and drops under the words when wrapped.
    expect(row.querySelectorAll('a, button')).toHaveLength(1);
    expect(row.lastElementChild).toBe(screen.getByRole('link', { name: 'Open' }));
    expect(classOf(row)).toContain('flex-wrap');
    expect(classOf(row)).toContain('justify-end');
  });

  it('runs something as a button', () => {
    const onClick = vi.fn();
    render(<ul><NextStepRow fact={fact} second={second} action={{ label: 'Open', onClick }} /></ul>);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is the row it always was with Not now', () => {
    const { container } = render(<ul><NextStepRow fact={fact} second={second} action={{ label: 'Open', href: '/portfolio' }} onNotNow={() => {}} /></ul>);
    const row = container.querySelector('li')!;
    expect(row.dataset.stepButton).toBeUndefined();
    expect(row.textContent).toBe(`${fact}${second}OpenNot now`);
  });

  it('has a red dot for a holding that fell', () => {
    const { container } = render(<ul><NextStepRow kind="down" fact="BHP.AX is down 8% this month" second="The ASX 200 rose 1%" action={{ label: 'Open', href: '/portfolio/BHP.AX' }} /></ul>);
    const dot = container.querySelector('[data-step-dot="down"]')!;
    expect(classOf(dot)).toContain('bg-negative');
    expect(dot.getAttribute('aria-hidden')).toBe('true');
  });
});
