// @vitest-environment jsdom
/**
 * The two tracks of "Did it pay?" (mockups/practice-track-record-did-it-pay-v3.html): a trade between its stop and its
 * target, and how far along it is.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ProgressTrack, TrackKey, TradeBar } from '@/components/ScreenKitTracks';

afterEach(cleanup);

const price = (value: number) => ({ price: value, text: `US$${value.toFixed(2)}` });
const bar = () => document.querySelector<HTMLElement>('[data-trade-bar]');
const fills = () => Array.from(document.querySelectorAll<HTMLElement>('[data-trade-fill]'), (fill) => [fill.dataset.tradeFill, fill.style.left, fill.style.width]);
const mark = () => document.querySelector<HTMLElement>('[data-trade-mark]')?.style.left;
const keys = () => Array.from(document.querySelectorAll('[data-trade-key]'), (part) => part.textContent);

describe('TradeBar', () => {
  it('fills from the stop to the price paid and on to the target, with the price now in its place', () => {
    render(<TradeBar paid={190} stop={price(180)} target={price(220)} mark={{ price: 210, name: 'Price on 22 Dec' }} notes={['Target reached 8 Dec']} label="Bought at US$190.00" />);
    // US$40 across the middle 80% of the track, so US$10 is a fifth of the track.
    expect(fills()).toEqual([['stop', '10%', '20%'], ['target', '30%', '60%']]);
    expect(mark()).toBe('70%');
    expect(bar()!.textContent).toContain('Stop US$180.00');
    expect(bar()!.textContent).toContain('Target US$220.00');
    expect(keys()).toEqual(['Price on 22 Dec', 'Target reached 8 Dec']);
  });

  it('is one image by its label, with its words as plain text outside it', () => {
    render(<TradeBar paid={190} stop={price(180)} target={price(220)} mark={{ price: 210, name: 'Sold' }} label="Bought at US$190.00" />);
    const picture = screen.getByRole('img', { name: 'Bought at US$190.00' });
    expect(picture.textContent).toBe('');
    expect(picture.contains(screen.getByText('Sold'))).toBe(false);
  });

  it('shows a price past the target, or under the stop, past it', () => {
    const { rerender } = render(<TradeBar paid={100} stop={price(90)} target={price(110)} mark={{ price: 130, name: 'Now' }} label="Up" />);
    expect(fills()).toEqual([['stop', '10%', '20%'], ['target', '30%', '20%']]);
    expect(mark()).toBe('90%');
    rerender(<TradeBar paid={100} stop={price(90)} target={price(110)} mark={{ price: 70, name: 'Now' }} label="Down" />);
    expect(mark()).toBe('10%');
    expect(fills()[0]).toEqual(['stop', '50%', '20%']);
  });

  it('stands with only a stop, or only a target', () => {
    const { rerender } = render(<TradeBar paid={100} stop={price(90)} label="A stop" />);
    expect(fills()).toEqual([['stop', '10%', '80%']]);
    expect(bar()!.textContent).toBe('Stop US$90.00');
    rerender(<TradeBar paid={100} target={price(120)} label="A target" />);
    expect(fills()).toEqual([['target', '10%', '80%']]);
    expect(bar()!.textContent).toBe('Target US$120.00');
  });

  it('with no price for the mark, keeps the notes and draws no mark', () => {
    render(<TradeBar paid={100} stop={price(90)} target={price(110)} mark={{ price: Number.NaN, name: 'Price on 22 Dec' }} notes={['Not checked yet']} label="No price" />);
    expect(mark()).toBeUndefined();
    expect(keys()).toEqual(['Not checked yet']);
  });

  it('gives a stop over the price paid its words and no fill', () => {
    render(<TradeBar paid={100} stop={price(105)} target={price(120)} label="A stop moved up" />);
    expect(bar()!.textContent).toContain('Stop US$105.00');
    expect(fills().map(([name]) => name)).toEqual(['target']);
  });

  it('draws nothing with neither, or with no price paid', () => {
    const { rerender } = render(<TradeBar paid={100} mark={{ price: 110, name: 'Now' }} label="Neither" />);
    expect(bar()).toBeNull();
    rerender(<TradeBar paid={Number.NaN} stop={price(90)} label="No price paid" />);
    expect(bar()).toBeNull();
  });
});

describe('ProgressTrack', () => {
  const fill = () => document.querySelector<HTMLElement>('[data-progress-fill]')?.style.width;
  const ticks = () => Array.from(document.querySelectorAll<HTMLElement>('[data-progress-tick]'), (tick) => tick.style.left);

  it('fills to its share, with a tick at each day that matters', () => {
    render(<ProgressTrack share={2 / 60} ticks={[5 / 60, 20 / 60]} label="Day 2 of 60" />);
    expect(screen.getByRole('img', { name: 'Day 2 of 60' })).toBeTruthy();
    expect(fill()).toBe('3.3%');
    expect(ticks()).toEqual(['8.3%', '33.3%']);
  });

  it('stops at the end, and is empty at the start or when not known', () => {
    const { rerender } = render(<ProgressTrack share={1.4} label="Done" />);
    expect(fill()).toBe('100%');
    rerender(<ProgressTrack share={0} label="Day 0 of 60" />);
    expect(fill()).toBeUndefined();
    rerender(<ProgressTrack share={null} ticks={[0.5]} label="Not known" />);
    expect(fill()).toBeUndefined();
    expect(ticks()).toEqual(['50%']);
  });

  it('has one key for several bars, outside their pictures', () => {
    render(
      <>
        <ProgressTrack share={2 / 60} ticks={[5 / 60]} tone="accent" label="AAPL, day 2 of 60" />
        <ProgressTrack share={36 / 60} ticks={[5 / 60]} tone="accent" label="MSFT, day 36 of 60" />
        <TrackKey>Days 5, 20</TrackKey>
      </>,
    );
    expect(screen.getAllByRole('img')).toHaveLength(2);
    expect(screen.getByText('Days 5, 20').closest('[role="img"]')).toBeNull();
  });

  it('draws no tick on or past either end', () => {
    render(<ProgressTrack share={0.5} ticks={[0, 0.25, 1, 2]} label="Half way" />);
    expect(ticks()).toEqual(['25%']);
  });
});
