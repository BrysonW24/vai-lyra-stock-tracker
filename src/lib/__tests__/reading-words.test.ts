import { describe, expect, it } from 'vitest';
import { locationBandWord, macdBandWord, missingLine, rsiBandWord, volumeBandWord } from '@/lib/reading-words';

describe('band words follow the reading, not the points (row 570)', () => {
  it('RSI 36.4 is in the 35-50 band; 33.7 and 55 are not', () => {
    expect(rsiBandWord(36.4).text).toBe('in the band 35-50');
    expect(rsiBandWord(33.7).text).toBe('wants 35-50');
    expect(rsiBandWord(55).text).toBe('wants 35-50');
    expect(rsiBandWord(35).met && rsiBandWord(50).met).toBe(true);
  });
  it('0.98x volume meets the 0.8x floor; 0.73x does not', () => {
    expect(volumeBandWord(0.98).text).toBe('0.8x+ - confirms');
    expect(volumeBandWord(0.73).text).toBe('wants 0.8x+');
  });
  it('4% above the low is within the band; 14% is not', () => {
    expect(locationBandWord(4).met).toBe(true);
    expect(locationBandWord(14).text).toBe('wants within ~10%');
  });
  it('a negative histogram that is recovering meets the band; a weakening one does not', () => {
    expect(macdBandWord(-0.12, 'Recovering').met).toBe(true);
    expect(macdBandWord(-0.12, 'Weakening').met).toBe(false);
    expect(macdBandWord(0.2, 'Recovering').met).toBe(false);
  });
  it('the old RSI missing line is no longer printed beside an RSI that is below 50', () => {
    expect(missingLine('RSI is not yet below 50 and rising', { rsi: 36.4 })).toBe('RSI is below 50 but not rising yet');
    expect(missingLine('RSI is not yet below 50 and rising', { rsi: 58 })).toBe('RSI is not yet below 50');
    expect(missingLine('Volume confirmation is weak', { rsi: 36.4 })).toBe('Volume confirmation is weak');
  });
});
