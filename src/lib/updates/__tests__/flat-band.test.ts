/**
 * The flat band is one number in two languages: the worker that writes the read
 * (workers/stock_scanner/daily_read.py) and the app that works Solo's figures out. On 9 December
 * 2026 they disagreed about one name (finding F7). This test reads the Python file, so a change to
 * either side without the other fails here.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FLAT_BAND_PCT, describeMove, formatMove, moveSide } from '@/lib/updates/flat-band';

const worker = readFileSync(new URL('../../../../workers/stock_scanner/daily_read.py', import.meta.url), 'utf8');
const pct = (close: number, prior: number) => (close / prior - 1) * 100;

describe('the flat band', () => {
  it("is the same number as the worker's FLAT_BAND_PCT", () => {
    const found = worker.match(/^FLAT_BAND_PCT\s*=\s*([0-9.]+)/m);
    expect(found, 'FLAT_BAND_PCT is no longer defined at the top level of daily_read.py').not.toBeNull();
    expect(Number(found![1])).toBe(FLAT_BAND_PCT);
  });

  it('gives the edges to up and down, as the worker counts them', () => {
    // The worker: up is `v >= FLAT_BAND_PCT`, down is `v <= -FLAT_BAND_PCT`, flat is `abs(v) < FLAT_BAND_PCT`.
    expect(worker).toContain('v >= FLAT_BAND_PCT if sign > 0 else v <= -FLAT_BAND_PCT');
    expect(worker).toContain('abs(t.day_pct) < FLAT_BAND_PCT');
    expect(moveSide(FLAT_BAND_PCT)).toBe('up');
    expect(moveSide(-FLAT_BAND_PCT)).toBe('down');
    expect(moveSide(FLAT_BAND_PCT - 0.0001)).toBe('flat');
    expect(moveSide(-FLAT_BAND_PCT + 0.0001)).toBe('flat');
    expect(moveSide(0)).toBe('flat');
  });

  it('calls the real PTC row of 9 December 2026 flat, and Entegris up', () => {
    const ptc = pct(196.85, 196.9); // -0.0254%
    const entegris = pct(147.39, 147.31); // +0.0543%
    expect(moveSide(ptc)).toBe('flat');
    expect(describeMove(ptc)).toBe('flat');
    expect(moveSide(entegris)).toBe('up');
    expect(describeMove(entegris)).toBe('+0.1%');
  });

  it('never prints a signed zero', () => {
    for (const value of [-0.0254, -0.04, -0.0001, 0, 0.0001, 0.04]) {
      expect(formatMove(value)).toBe('0.0%');
      expect(describeMove(value)).toBe('flat');
    }
    expect(formatMove(2.14)).toBe('+2.1%');
    expect(formatMove(-0.4)).toBe('-0.4%');
    expect(formatMove(-12.94)).toBe('-12.9%');
  });
});
