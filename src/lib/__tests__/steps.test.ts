import { describe, expect, it } from 'vitest';
import { daySteps } from '@/lib/day-steps';
import type { DayFigure } from '@/lib/portfolio-figures';
import { addUp, placeSteps } from '@/lib/steps';

const sum = (steps: number[]) => steps.reduce((all, step) => all + step, 0);
/** The figure a reader sees, as a number: "-A$1,234.50" is -1234.5. */
const read = (text: string) => Number(text.replace(/[^\d.-]/g, ''));
const day = (money: number, over: Partial<DayFigure> = {}): DayFigure => ({ currency: 'AUD', money, pct: 0.7, read: 4, of: 4, leftOut: [], when: 'on Wednesday', ...over });
const push = (symbol: string, money: number) => ({ symbol, money, points: money / 100 });
const shown = (moves: number[], over?: Partial<DayFigure>) => daySteps(day(sum(moves), over), moves.map((money, at) => push(`N${at}`, money)).sort((a, b) => b.money - a.money))!;

describe('steps that add up', () => {
  it('keeps the total and puts each step within one unit of its true figure', () => {
    // Four steps of 1.4 make 5.6: rounded alone they print 1 + 1 + 1 + 1 under a 6.
    expect(addUp([1.4, 1.4, 1.4, 1.4], 5.6, 1)).toEqual({ steps: [1, 1, 2, 2], total: 6 });
    for (let run = 1; run <= 400; run += 1) {
      const steps = Array.from({ length: (run % 8) + 1 }, (_, at) => Math.sin(run * 7.3 + at * 2.1) * 10 ** (run % 6));
      const total = sum(steps);
      for (const unit of [1, 0.01]) {
        const added = addUp(steps, total, unit)!;
        expect(sum(added.steps)).toBe(added.total);
        expect(added.total).toBe(Math.round(total / unit) || 0);
        added.steps.forEach((step, at) => {
          expect(Math.abs(step - steps[at]! / unit)).toBeLessThan(1);
          expect(step * steps[at]!).toBeGreaterThanOrEqual(0);
        });
      }
    }
  });

  it('refuses steps that are not the parts of the total', () => {
    expect(addUp([1, 2], 4, 1)).toBeNull();
    expect(addUp([1, NaN], 1, 1)).toBeNull();
  });

  it('starts each bar where the last one stopped, on both sides of nought', () => {
    const rows = [95, -60, -140, -395].map((value) => ({ name: String(value), value, text: '' }));
    const { nought, bars } = placeSteps([...rows, { name: 'Your day', value: -500, text: '', total: true }]);
    bars.slice(1, 4).forEach(({ from }, at) => expect(from).toBeCloseTo(bars[at]!.to, 9));
    expect(bars[0]!.from).toBe(nought);
    expect(bars[4]).toEqual({ from: nought, to: bars[3]!.to });
    for (const { from, to } of bars) for (const at of [from, to]) expect(at >= 0 && at <= 98).toBe(true);
  });
});

describe('your day in steps', () => {
  it('prints steps that add up to the printed total, to the cent on a small day', () => {
    for (const moves of [[410.4, 265.4, 40.4, -115.4], [3.333, 3.333, 3.333], [0.004, 0.004, -0.004], [120.5, -0.4, -0.4, -0.4], [12_345.67, -8_000.49, -4_345.5]]) {
      const { rows, figure } = shown(moves);
      const total = read(rows.at(-1)!.text);
      expect(rows.at(-1)!.text).toBe(figure);
      expect(Math.round(sum(rows.slice(0, -1).map(({ text }) => read(text))) * 100)).toBe(Math.round(total * 100));
    }
    expect(shown([3.333, 3.333, 3.333]).figure).toBe('+A$10.00');
    expect(shown([410, 265, 40, -115])).toMatchObject({ label: 'What moved your portfolio on Wednesday', figure: '+A$600', tone: 'up', second: '+0.7%', notes: ['N0 did most of it'] });
  });

  it('counts what fell on a day it fell', () => {
    expect(shown([95, -60, -140, -395], { pct: -0.6 })).toMatchObject({ figure: '-A$500', tone: 'down', notes: ['3 of your 4 holdings fell'] });
    expect(shown([-60, -140]).notes).toEqual(['Both holdings fell']);
    expect(shown([-60, -140, -395]).notes).toEqual(['All 3 holdings fell']);
  });

  it('keeps the six largest of more than eight and adds the rest into one', () => {
    const { rows } = shown([900, 700, 500, 300, 20, 10, 5, -5, -400, -600], { read: 10, of: 10 });
    expect(rows.map(({ name }) => name)).toEqual(['N0', 'N1', 'N2', 'N3', 'N8', 'N9', '4 others', 'Your day']);
    expect(rows.at(-2)!.text).toBe('+A$30');
  });

  it('names what was left out, and says "So far"', () => {
    const { rows, second, notes } = shown([410, 265, 40], { pct: null, read: 3, of: 4, leftOut: ['BHP.AX'] });
    expect([second, ...notes, rows.at(-1)!.name]).toEqual(['3 of 4 holdings', 'No move to count for BHP.AX, so it is left out', 'So far']);
  });

  it('draws no steps for one holding, and nothing when no move was read', () => {
    expect(shown([265], { read: 1, of: 1 })).toMatchObject({ rows: [], notes: ['You hold 1 name, so it is the whole day'] });
    expect(daySteps(day(0, { read: 0 }), [])).toBeNull();
  });
});
