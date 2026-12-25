// @vitest-environment jsdom
/**
 * The Australia tape on a 320 phone. Its two figures do not fit beside its name there, and a moving row started with
 * its first letter under the fade and its figure past the hold button. Below 366 it stands still instead, each name
 * over its figure. What a browser lays out is checked in tests/e2e/economy-strip-320.e2e.ts; this is what is drawn.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { HomeTape, type TapeEntry } from '@/components/HomeTape';
import { MacroContextStrip } from '@/components/MacroContextStrip';
import { getMacroContext } from '@/lib/macro-context';
import { formatMove } from '@/lib/updates/flat-band';

afterEach(cleanup);

const figure = (name: string, extra: Partial<Extract<TapeEntry, { kind: 'figure' }>['figure']> = {}): TapeEntry => ({
  kind: 'figure',
  figure: { key: name, name, value: '4.35%', href: '/economy', ...extra },
});
const row = () => within(screen.getByRole('list', { name: 'Australia figures' })).getAllByRole('listitem');
/** What a figure's link holds, in the order a 320 phone shows it: the parts by their `order`, then as written. */
const shownOrder = (link: Element) =>
  [...link.children]
    .map((part, index) => ({ part, index, order: Number(/max-\[365px\]:order-(\d)/.exec(part.className)?.[1] ?? 0) }))
    .sort((a, b) => a.order - b.order || a.index - b.index)
    .map(({ part }) => (part.className.includes('basis-full') ? '/' : part.textContent));

describe('the Australia tape below 366', () => {
  it('asks to stand still with its name above its figures', async () => {
    render(<MacroContextStrip data={await getMacroContext('AU')} />);
    const tape = document.querySelector('[data-tape="Australia"]')!;
    expect(tape.className).toContain('max-[365px]:flex-wrap');
    // The moving run and the hold button are put away there, and the still row is shown in their place.
    expect(tape.querySelector('.tape-run')!.parentElement!.className).toContain('max-[365px]:!hidden');
    expect(screen.getByRole('button', { name: 'Pause the Australia tape' }).className).toContain('max-[365px]:!hidden');
    expect(screen.getByRole('list', { name: 'Australia figures' }).className).toContain('max-[365px]:!grid');
    expect(row()).toHaveLength(2);
  });

  it('puts each name on the first line, with its sample mark, and the figure and its move on the second', () => {
    render(<HomeTape name="Australia" stack entries={[figure('Cash rate', { sample: true }), figure('AUD/USD', { value: '0.6634', move: 0.21, sample: true }), figure('Average cash rate', { value: '3.60%' })]} />);
    const [cash, dollar, average] = row().map((item) => shownOrder(item.querySelector('a')!));
    expect(cash).toEqual(['Cash rate', 'Sample', '/', '4.35%']);
    expect(dollar).toEqual(['AUD/USD', 'Sample', '/', '0.6634', formatMove(0.21)]);
    expect(average).toEqual(['Average cash rate', '/', '3.60%']);
  });

  it('is two lines for every figure, whatever it carries, so the tape is one height', () => {
    render(<HomeTape name="Australia" stack entries={[figure('Cash rate'), figure('AUD/USD', { move: -0.4, sample: true, when: 'at 1:05am' })]} />);
    for (const item of row()) expect(shownOrder(item.querySelector('a')!).filter((part) => part === '/')).toHaveLength(1);
  });

  it('reads the same as before from 366 up: name, figure, sample mark, move', () => {
    render(<HomeTape name="Australia" stack entries={[figure('AUD/USD', { value: '0.6634', move: 0.21, sample: true })]} />);
    const link = row()[0]!.querySelector('a')!;
    expect([...link.children].filter((part) => !part.className.includes('basis-full')).map((part) => part.textContent)).toEqual(['AUD/USD', '0.6634', 'Sample', formatMove(0.21)]);
    // The line's turn takes no room there.
    expect(link.querySelector('[aria-hidden]')!.className.split(' ')).toContain('hidden');
  });

  it('leaves a tape that was not asked to stack as it was', () => {
    const { container } = render(<HomeTape name="Markets" entries={[figure('S&P 500', { sample: true, move: 0.3 })]} />);
    expect(container.innerHTML).not.toContain('365px');
  });
});
