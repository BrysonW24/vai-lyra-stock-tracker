/**
 * The reasons under a row of Ones to watch (home-v3.html, 24 Dec 2026): each one a fact the scan row holds,
 * and none drawn when its fact is not true or was not read.
 */
import { describe, expect, it } from 'vitest';
import { VOLUME_REASON_FROM, watchReasons } from '@/lib/watch-reasons';

const row = (extra: Partial<Parameters<typeof watchReasons>[0]> = {}) => ({
  volumeRatio: 1, distanceFromLow: 30, priceChange1d: 0.5, priceVsSma50: -4, scoredOn: 'daily' as const, sample: false, ...extra,
});

describe('watchReasons', () => {
  it('gives no reason for an ordinary day', () => {
    expect(watchReasons(row())).toEqual([]);
  });

  it('says volume against usual with its figure, from one and a half times', () => {
    expect(VOLUME_REASON_FROM).toBe(1.5);
    expect(watchReasons(row({ volumeRatio: 2 }))).toEqual(['Volume 2x usual']);
    expect(watchReasons(row({ volumeRatio: 2.44 }))).toEqual(['Volume 2.4x usual']);
    expect(watchReasons(row({ volumeRatio: 1.5 }))).toEqual(['Volume 1.5x usual']);
    expect(watchReasons(row({ volumeRatio: 1.49 }))).toEqual([]);
  });

  it('says it bounced off its low only when it is near the low and up on the day', () => {
    expect(watchReasons(row({ distanceFromLow: 4.2, priceChange1d: 1.2 }))).toEqual(['Bounced off its low']);
    // Near its low and still falling is not a bounce.
    expect(watchReasons(row({ distanceFromLow: 4.2, priceChange1d: -0.3 }))).toEqual([]);
    expect(watchReasons(row({ distanceFromLow: 4.2, priceChange1d: 0 }))).toEqual([]);
    // Up on the day but well clear of its low is not one either.
    expect(watchReasons(row({ distanceFromLow: 10.1, priceChange1d: 1.2 }))).toEqual([]);
    expect(watchReasons(row({ distanceFromLow: 10, priceChange1d: 1.2 }))).toEqual(['Bounced off its low']);
  });

  it('says above its 50-day line only for a row read on daily bars', () => {
    expect(watchReasons(row({ priceVsSma50: 3.1 }))).toEqual(['Above its 50-day line']);
    expect(watchReasons(row({ priceVsSma50: 0 }))).toEqual([]);
    // The hourly scan's 50 is 50 hourly bars, so the row cannot say "50-day".
    expect(watchReasons(row({ priceVsSma50: 3.1, scoredOn: undefined }))).toEqual([]);
    expect(watchReasons(row({ priceVsSma50: 3.1, scoredOn: 'hourly' }))).toEqual([]);
    // The no-account screen reads daily bars.
    expect(watchReasons(row({ priceVsSma50: 3.1, scoredOn: undefined }), true)).toEqual(['Above its 50-day line']);
  });

  it('leaves out a figure that was not read, and never treats it as nought', () => {
    expect(watchReasons(row({ volumeRatio: Number.NaN, distanceFromLow: Number.NaN, priceVsSma50: Number.NaN, priceChange1d: Number.NaN }))).toEqual([]);
    expect(watchReasons(row({ distanceFromLow: 4, priceChange1d: Number.NaN }))).toEqual([]);
  });

  it('puts them in one order: volume, the bounce, then the 50-day line', () => {
    expect(watchReasons(row({ volumeRatio: 3, distanceFromLow: 2, priceChange1d: 0.8, priceVsSma50: 1 }))).toEqual(['Volume 3x usual', 'Bounced off its low', 'Above its 50-day line']);
  });
});
