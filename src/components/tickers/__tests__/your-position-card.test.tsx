// @vitest-environment jsdom
/**
 * The "Your position" card as ticker-v3.html draws it (frame 1f), for a made-up company, NWR. The figures are
 * made in your-position.ts and tested there; this checks what the card shows, and what it leaves out.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { YourPositionCard } from '@/components/tickers/YourPositionCard';
import type { YourPosition } from '@/components/tickers/your-position';

const DRAWN: YourPosition = {
  value: 'US$3,364',
  shares: '40 shares',
  sinceBought: { text: '+22%', tone: 'up' },
  noGain: null,
  line: [0, 1.5, -4.3, 19.8, 22],
  today: { label: 'Today', text: '+US$59.60', tone: 'up' },
  notes: [],
};
const card = (position: Partial<YourPosition> = {}) => {
  render(<YourPositionCard symbol="NWR" position={{ ...DRAWN, ...position }} />);
  return screen.getByTestId('your-position');
};
afterEach(cleanup);

describe('Your position, as drawn', () => {
  it('shows the value over the shares, the gain since bought, and today in money', () => {
    const box = card();
    expect(within(box).getByRole('heading', { name: 'Your position' })).toBeTruthy();
    const rows = within(box).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain('US$3,364');
    expect(rows[0]!.textContent).toContain('40 shares');
    expect(rows[0]!.textContent).toContain('+22%');
    expect(rows[0]!.textContent).toContain('since bought');
    expect(rows[1]!.textContent).toContain('Today');
    expect(rows[1]!.textContent).toContain('+US$59.60');
  });

  it('draws the line since bought beside the gain, and opens Portfolio from the first row', () => {
    const box = card();
    const first = within(box).getAllByRole('listitem')[0]!;
    expect(first.querySelector('svg path[data-line="up"]')).not.toBeNull();
    expect(within(first).getByRole('link').getAttribute('href')).toBe('/portfolio');
    // Today is a figure, not a place to go.
    expect(within(within(box).getAllByRole('listitem')[1]!).queryByRole('link')).toBeNull();
  });

  it('colours a fall as a fall', () => {
    const box = card({ sinceBought: { text: '-13%', tone: 'down' }, line: [0, -5, -13], today: { label: 'On Wednesday', text: '-US$24.00', tone: 'down' } });
    expect(box.querySelector('svg path[data-line="down"]')).not.toBeNull();
    expect(box.textContent).toContain('On Wednesday');
    expect(box.textContent).toContain('-US$24.00');
  });
});

describe('what is not known is left out, never drawn as a dash or a zero', () => {
  it('no day change: no Today row', () => {
    const box = card({ today: null });
    expect(within(box).getAllByRole('listitem')).toHaveLength(1);
    expect(box.textContent).not.toContain('Today');
  });

  it('no line: the gain stands without one', () => {
    const box = card({ line: null });
    expect(box.querySelector('svg path[data-line]')).toBeNull();
    expect(box.textContent).toContain('+22%');
  });

  it('no cost saved: the value shows, and the gain reads in Portfolio\'s words', () => {
    const box = card({ sinceBought: null, noGain: 'No cost saved', line: null, notes: ['1 holding has no cost saved: NWR - left out of gain.'] });
    expect(box.textContent).toContain('US$3,364');
    expect(box.textContent).toContain('No cost saved');
    expect(box.textContent).not.toContain('since bought');
    expect(box.textContent).toContain('1 holding has no cost saved: NWR - left out of gain.');
  });

  it('a share count in doubt: no value, no count and no gain, only that it is held and why', () => {
    const box = card({ value: null, shares: null, sinceBought: null, noGain: 'Checking splits', line: null, today: null, notes: ['Checking share splits for NWR.'] });
    const rows = within(box).getAllByRole('listitem');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.textContent).toContain('You hold NWR');
    expect(box.textContent).not.toMatch(/\$\d/);
    expect(box.textContent).not.toContain('%');
    expect(box.textContent).toContain('Checking share splits for NWR.');
  });

  it('splits that could not be read: the value stays, and the gain reads "Share count unclear"', () => {
    const box = card({ value: 'US$400', sinceBought: null, noGain: 'Share count unclear', line: null, today: null, notes: ['Share splits could not be read for NWR: value, weights and gain may not account for a split.'] });
    const rows = within(box).getAllByRole('listitem');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.textContent).toContain('US$400');
    expect(rows[0]!.textContent).toContain('Share count unclear');
    expect(box.textContent).not.toContain('%');
    expect(box.textContent).not.toContain('since bought');
    expect(box.querySelector('svg path[data-line]')).toBeNull();
    expect(box.textContent).toContain('Share splits could not be read for NWR');
  });

  it('no price: the share count stands alone', () => {
    const box = card({ value: null, sinceBought: null, noGain: 'No cost saved', line: null, today: null, notes: ['1 holding not priced: NWR'] });
    expect(within(box).getAllByRole('listitem')[0]!.textContent).toContain('40 shares');
    expect(box.textContent).not.toContain('No cost saved');
  });
});
