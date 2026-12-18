// @vitest-environment jsdom
/**
 * Board row 455 (audit V4-117, V4-118, V4-120): the "?" tip stays on the screen and the "Learn more" link
 * lands on the topic. Each test fails on the old code.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MetricHelp } from '@/components/education/MetricHelp';
import { TopicView } from '@/components/education/EducationHub';
import { getModule } from '@/lib/education';

const back = vi.fn();
const push = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ back, push }),
}));

afterEach(() => {
  cleanup();
  back.mockReset();
  push.mockReset();
});

function placeAt(left: number, width: number) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ left, right: left + 16, top: 0, bottom: 16, width: 16, height: 16, x: left, y: 0, toJSON: () => ({}) }) as DOMRect,
  );
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
}

describe('the "?" tip stays inside the screen (V4-118)', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('opens to the right when there is room', () => {
    placeAt(20, 375);
    render(<MetricHelp moduleId="rsi" text="RSI is a speed gauge." />);
    fireEvent.click(screen.getByRole('button'));
    const tip = document.querySelector('[data-metric-tip]')!;
    expect(tip.getAttribute('data-align')).toBe('left');
    expect(tip.className).toContain('left-0');
  });

  it('hangs from the right edge of the "?" when a tip to its right would leave the screen', () => {
    placeAt(300, 375);
    render(<MetricHelp moduleId="rsi" text="RSI is a speed gauge." />);
    fireEvent.click(screen.getByRole('button'));
    const tip = document.querySelector('[data-metric-tip]')!;
    expect(tip.getAttribute('data-align')).toBe('right');
    expect(tip.className).toContain('right-0');
    expect(tip.className).not.toContain('left-0');
  });

  it('never inherits an uppercase, spaced heading, and is never wider than the screen', () => {
    placeAt(20, 375);
    render(<MetricHelp moduleId="rsi" text="RSI is a speed gauge." />);
    fireEvent.click(screen.getByRole('button'));
    const tip = document.querySelector('[data-metric-tip]')!;
    expect(tip.className).toContain('normal-case');
    expect(tip.className).toContain('tracking-normal');
    expect(tip.className).toContain('max-w-[calc(100vw-1.5rem)]');
  });
});

describe('the "?" is a 44px target and closes (V4-117)', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('the button around the small glyph is padded out to 44px, with the margin given back', () => {
    render(<MetricHelp moduleId="rsi" text="RSI is a speed gauge." />);
    const button = screen.getByRole('button');
    // The root is 15px, so p-3.5 came to 41px (row 597): the box is h-11/w-11, pinned to 44px, and the
    // margin gives back (44 - 15) / 2 = 14.5px so the label beside it does not move.
    expect(button.className.split(' ')).toEqual(expect.arrayContaining(['h-11', 'w-11', '-m-[14.5px]']));
  });

  it('opening a second tip closes the first: a tap outside it is the backdrop', () => {
    placeAt(20, 375);
    render(
      <>
        <MetricHelp moduleId="rsi" text="First tip." />
        <MetricHelp moduleId="macd" text="Second tip." />
      </>,
    );
    const [first] = screen.getAllByRole('button');
    fireEvent.click(first);
    expect(screen.getByText('First tip.')).toBeTruthy();
    fireEvent.click(document.querySelector('.fixed.inset-0')!);
    expect(screen.queryByText('First tip.')).toBeNull();
  });

  it('the "Learn more" link is a 44px tap target', () => {
    placeAt(20, 375);
    render(<MetricHelp moduleId="rsi" text="RSI is a speed gauge." />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText(/Learn more/).closest('a')!.className).toContain('min-h-11');
  });
});

describe('"Learn more" lands on the topic (V4-120)', () => {
  const rsi = getModule('rsi')!;

  it('links to the topic\'s own page', () => {
    render(<MetricHelp moduleId="rsi" text="RSI is a speed gauge." />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText(/Learn more/).closest('a')!.getAttribute('href')).toBe('/education/topics/rsi');
  });

  it('goes back to the screen the reader came from in Lyra', () => {
    Object.defineProperty(document, 'referrer', { configurable: true, value: `${window.location.origin}/tickers/NVDA` });
    window.history.pushState({}, '', '/education/topics/rsi');
    render(<TopicView module={rsi} example={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(back).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });

  it('goes to All topics when the reader arrived from outside Lyra', () => {
    Object.defineProperty(document, 'referrer', { configurable: true, value: 'https://mail.example.com/' });
    render(<TopicView module={rsi} example={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(push).toHaveBeenCalledWith('/education/topics');
    expect(back).not.toHaveBeenCalled();
  });
});
