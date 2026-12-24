// @vitest-environment jsdom
/** Portfolio's chart pieces (portfolio-v3.html): the time a chart covers, a mark where a holding's line starts, and your own line in the legend. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChartKeys, LinesChart, PinKeys, type LinePin } from '@/components/ScreenKitCharts';
import { SpanSwitch } from '@/components/ScreenKitForms';

afterEach(cleanup);

describe('SpanSwitch', () => {
  const options = [
    { value: '1w', label: '1W' },
    { value: '1m', label: '1M' },
    { value: '1y', label: '1Y' },
    { value: 'all', label: 'Since bought' },
  ];

  it('is one named group of choices with the chosen one marked, and says which was tapped', () => {
    const onChange = vi.fn();
    render(<SpanSwitch label="Time shown" value="all" onChange={onChange} options={options} />);
    const group = screen.getByRole('radiogroup', { name: 'Time shown' });
    expect(within(group).getAllByRole('radio').map((choice) => [choice.textContent, choice.getAttribute('aria-checked')])).toEqual([
      ['1W', 'false'],
      ['1M', 'false'],
      ['1Y', 'false'],
      ['Since bought', 'true'],
    ]);
    fireEvent.click(screen.getByRole('radio', { name: '1M' }));
    expect(onChange.mock.calls).toEqual([['1m']]);
  });
});

describe('marks on several lines', () => {
  const lines = [
    { name: 'CBA.AX', slot: 0, points: [0, 10, 20, 22] },
    { name: 'NVDA', slot: 1, points: [null, null, 0, 40] },
  ];
  const marks = (pins: LinePin[]) => {
    const { container } = render(<LinesChart label="Two holdings" lines={lines} pins={pins} />);
    return [...container.querySelectorAll<HTMLElement>('[data-pin]')];
  };

  it('puts each mark on its own line, on its day and at that line’s height', () => {
    const drawn = marks([{ name: 'CBA.AX', at: 0, kind: 'buy' }, { name: 'NVDA', at: 2, kind: 'buy' }, { name: 'CBA.AX', at: 2, kind: 'sell' }]);
    expect(drawn.map((mark) => [mark.getAttribute('data-pin-on'), mark.getAttribute('data-pin'), mark.style.left])).toEqual([
      ['CBA.AX', 'buy', '0%'],
      ['NVDA', 'buy', '66.7%'],
      ['CBA.AX', 'sell', '66.7%'],
    ]);
    // On the same day the two lines stand at 0% and 20%, so the marks do too: the higher figure is nearer the top.
    expect(drawn[0]?.style.top).toBe(drawn[1]?.style.top);
    expect(parseFloat(drawn[2]!.style.top)).toBeLessThan(parseFloat(drawn[1]!.style.top));
  });

  it('draws the shape the key under the chart names, and is silent', () => {
    const [mark] = marks([{ name: 'CBA.AX', at: 0, kind: 'buy' }]);
    const { container } = render(<PinKeys label="Marks" kinds={['buy']} />);
    expect(mark?.querySelector('svg')?.innerHTML).toBe(container.querySelector('svg')?.innerHTML);
    expect(mark?.getAttribute('aria-hidden')).toBe('true');
  });

  it('leaves out a mark with no place to stand: before its line starts, past its end, or on a name not drawn', () => {
    expect(marks([{ name: 'NVDA', at: 0, kind: 'buy' }, { name: 'CBA.AX', at: 9, kind: 'buy' }, { name: 'BHP.AX', at: 0, kind: 'buy' }])).toEqual([]);
  });
});

it('names your own line in the legend with its figure, told apart from the index and from the names grouped as Other', () => {
  render(<ChartKeys label="Lines" keys={[{ name: 'You', value: '+18.4%', slot: 'own' }, { name: 'S&P 500', value: '+16.3%', slot: 'index' }, { name: 'Other', slot: 'other' }]} />);
  const items = within(screen.getByRole('list', { name: 'Lines' })).getAllByRole('listitem');
  expect(items.map((item) => item.textContent)).toEqual(['You+18.4%', 'S&P 500+16.3%', 'Other']);
  expect(new Set(items.map((item) => item.firstElementChild?.outerHTML)).size).toBe(3);
});
