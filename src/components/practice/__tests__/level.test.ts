import { describe, expect, it } from 'vitest';
import { levelOf, levelWrong, moreCouldFix, type LevelSide } from '../level';

/** What is on the box after each key, typed one at a time with no pause. */
const typed = (text: string) => [...text].map((_, at) => text.slice(0, at + 1));
const saidAtOnce = (text: string, price: number, side: LevelSide) => !moreCouldFix(text, price, side) && levelWrong(text, price, side) !== undefined;
const cents = (amount: number) => amount.toFixed(2);

describe('a stop or target, one key at a time', () => {
  it.each([
    [82.4, '100'], [82.4, '82.90'], [82.4, '82.41'], [84.1, '100'], [5.2, '12'], [5.2, '5.50'], [0.45, '0.48'], [0.045, '0.05'], [999.5, '1,000'],
  ])('at a price of %s, a target of %s is never called wrong on the way', (price, target) => {
    expect(typed(target).filter((text) => saidAtOnce(text, price, 'target'))).toEqual([]);
    expect(levelWrong(target, price, 'target')).toBeUndefined();
  });

  it('never calls a right level wrong on the way, at any price from $1 to $400', () => {
    const early: string[] = [];
    let tried = 0;
    for (let price = 1; price <= 400; price += price < 20 ? 0.37 : 3.7) {
      const now = Number(cents(price));
      for (const away of [5, 10, 20, 35, 50]) {
        for (const [side, level] of [['target', now * (1 + away / 100)], ['stop', now * (1 - away / 100)]] as const) {
          tried += 1;
          const words = cents(level);
          if (levelWrong(words, now, side)) early.push(`${side} ${words} at ${now} is not right to start with`);
          for (const text of typed(words)) if (saidAtOnce(text, now, side)) early.push(`${side} ${words} at ${now}: "${text}"`);
        }
      }
    }
    expect(tried).toBeGreaterThan(1000);
    expect(early).toEqual([]);
  });

  it('says so at once when more digits cannot help', () => {
    for (const text of ['90', '90.', '82.4', '82.40', '830']) expect(saidAtOnce(text, 82.4, 'stop'), text).toBe(true);
    for (const text of ['82.3', '82.39', '80.0', 'soon', '9.0.1']) expect(saidAtOnce(text, 82.4, 'target'), text).toBe(true);
    // Deleting is not adding: 82.3 less a digit could still become 82.9.
    for (const text of ['82.', '82', '8', '82.4', '82.40']) expect(saidAtOnce(text, 82.4, 'target'), text).toBe(false);
  });

  it('takes "90." as 90, and an unfinished "0." as no price yet', () => {
    expect(levelOf('90.')).toBe(90);
    expect(levelOf('1,250.5')).toBe(1250.5);
    expect(levelOf('')).toBeNull();
    for (const text of ['0', '0.', '0.0', '.']) {
      expect(levelOf(text)).toBeNaN();
      expect(moreCouldFix(text, 0.045, 'target')).toBe(true);
      expect(moreCouldFix(text, 0.045, 'stop')).toBe(true);
    }
    // 0.09 is the most "0.0" can come to.
    expect(moreCouldFix('0.0', 0.45, 'target')).toBe(false);
  });
});
