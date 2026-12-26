import { describe, it, expect } from 'vitest';
import { DEFAULT_ALERTS, DEFAULT_STRATEGY } from '@/lib/onboarding';
import {
  alertsAnswered,
  alreadyHeldNotice,
  heldGoOnNotice,
  answeredProfile,
  capitalAnswered,
  classifySaveResponse,
  answeredCapital,
  holdingsToAdd,
  mergeCapital,
  profileAnswered,
  shouldBlockCompletion,
  strategyAnswered,
  clearedFigures,
  notCleared,
} from '@/lib/onboarding-save';

/**
 * 2026-07-27 audit V7: handleFinish's save orchestration - the most user-critical logic in the
 * vertical - had zero tests. The dangerous regression is a swallowed 401: showing "You're all set"
 * while the user's book silently dropped. These pin the exact classification handleFinish applies to
 * every /api/watchlist and /api/portfolio response, and the block-the-success-beat decision.
 */

describe('classifySaveResponse', () => {
  it('a genuine ok+ok response is saved', () => {
    expect(classifySaveResponse({ ok: true, body: { ok: true } })).toBe('ok');
  });

  it('a demo-mode response is never a failure, even on a non-ok status', () => {
    expect(classifySaveResponse({ ok: false, body: { demo: true } })).toBe('demo');
  });

  it('RED: a 401 (no valid session cookie) is a real failure, not a save', () => {
    // The exact swallow the audit warns about: a 401 must never read as saved.
    expect(classifySaveResponse({ ok: false, body: { error: 'HTTP 401' } })).toBe('failed');
  });

  it('RED: a 5xx / empty body is a real failure', () => {
    expect(classifySaveResponse({ ok: false, body: {} })).toBe('failed');
    expect(classifySaveResponse({ ok: false, body: null })).toBe('failed');
  });

  it('an ok HTTP status without body.ok is still a failure (the API did not confirm the write)', () => {
    expect(classifySaveResponse({ ok: true, body: {} })).toBe('failed');
  });

  it('an "already in your watchlist" duplicate is a soft success', () => {
    expect(
      classifySaveResponse({
        ok: true,
        body: { error: 'AMD is already in your watchlist' },
        duplicatePattern: /already in your watchlist/i,
      }),
    ).toBe('ok');
  });
});

describe('shouldBlockCompletion', () => {
  it('does not block when nothing failed', () => {
    expect(shouldBlockCompletion([])).toBe(false);
  });

  it('blocks the success beat when any real failure landed', () => {
    expect(shouldBlockCompletion(['your portfolio holdings'])).toBe(true);
    expect(shouldBlockCompletion(['2 watchlist tickers', 'your profile and preferences'])).toBe(true);
  });
});

// Board row 494: a second run of setup writes only what was answered in that run.
describe('what counts as answered in one run of setup', () => {
  it('a profile with nothing chosen is not an answer, and only chosen questions are kept', () => {
    expect(profileAnswered({})).toBe(false);
    expect(profileAnswered(undefined)).toBe(false);
    expect(profileAnswered({ riskComfort: 'aggressive' })).toBe(true);
    expect(answeredProfile({ riskComfort: 'aggressive', experienceLevel: undefined })).toEqual({ riskComfort: 'aggressive' });
  });

  it('the currency the money form fills in by itself is not an answer', () => {
    expect(capitalAnswered(undefined)).toBe(false);
    expect(capitalAnswered({})).toBe(false);
    expect(capitalAnswered({ baseCurrency: 'AUD' })).toBe(false);
    expect(capitalAnswered({ baseCurrency: 'AUD', simulationEnabled: false })).toBe(false);
    expect(capitalAnswered({ baseCurrency: 'NZD' })).toBe(true);
    expect(capitalAnswered({ baseCurrency: 'AUD', cashAvailable: 0 })).toBe(true);
    expect(capitalAnswered({ baseCurrency: 'AUD', simulationEnabled: true })).toBe(true);
  });

  it('a cleared outcome is an answer, so the saved outcome is cleared; a missing one is not', () => {
    expect(capitalAnswered({ baseCurrency: 'AUD', primaryOutcome: null })).toBe(true);
    expect(capitalAnswered({ baseCurrency: 'AUD', primaryOutcome: undefined })).toBe(false);
  });

  it('alert choices left as the step opened are not an answer, whatever push says', () => {
    expect(alertsAnswered(undefined)).toBe(false);
    expect(alertsAnswered(DEFAULT_ALERTS)).toBe(false);
    expect(alertsAnswered({ ...DEFAULT_ALERTS, pushEnabled: false })).toBe(false);
    expect(alertsAnswered({ ...DEFAULT_ALERTS, macroAlerts: true })).toBe(true);
    expect(alertsAnswered({ ...DEFAULT_ALERTS, digestTime: '07:30' })).toBe(true);
  });

  it('Push counts as an answer only where this browser has granted it, or the reader moved the switch', () => {
    // Not granted: the step shows Push off by itself, so "off" is not the reader's answer.
    expect(alertsAnswered({ ...DEFAULT_ALERTS, pushEnabled: false }, { granted: false })).toBe(false);
    // Granted: the step opens on Push on, so "off" is a choice and "on" is how it opened.
    expect(alertsAnswered({ ...DEFAULT_ALERTS, pushEnabled: false }, { granted: true })).toBe(true);
    expect(alertsAnswered({ ...DEFAULT_ALERTS, pushEnabled: true }, { granted: true })).toBe(false);
    // Turning Push on is what grants it, so the switch then matches the default: the move itself counts.
    expect(alertsAnswered({ ...DEFAULT_ALERTS, pushEnabled: true }, { granted: true, changed: true })).toBe(true);
  });

  it('the strategy the step opens on is not an answer', () => {
    expect(strategyAnswered(undefined)).toBe(false);
    expect(strategyAnswered(DEFAULT_STRATEGY)).toBe(false);
    expect(strategyAnswered({ ...DEFAULT_STRATEGY, overrides: { rsiLow: 30 } })).toBe(true);
    expect(strategyAnswered({ strategyId: 'another-strategy', overrides: {} })).toBe(true);
  });
});

describe('setup only adds to a book', () => {
  const typed = [{ symbol: 'nvda ' }, { symbol: 'AMD' }, { symbol: 'CBA.AX' }];

  it('does not send a ticker already held, or one an earlier try of this run added', () => {
    expect(holdingsToAdd(typed, new Set(['NVDA']), new Set())).toEqual([{ symbol: 'AMD' }, { symbol: 'CBA.AX' }]);
    expect(holdingsToAdd(typed, new Set(['NVDA']), new Set(['AMD']))).toEqual([{ symbol: 'CBA.AX' }]);
    expect(holdingsToAdd(typed, new Set(['NVDA', 'AMD', 'CBA.AX']), new Set())).toEqual([]);
  });

  it('sends everything when the book could not be read: the endpoint then leaves a held ticker alone', () => {
    expect(holdingsToAdd(typed, null, new Set())).toEqual(typed);
  });

  it('says which tickers were left alone, for one and for several', () => {
    expect(heldGoOnNotice(['NVDA'])).toBe('You already hold NVDA, so press the button again to go on without changing it.');
    expect(alreadyHeldNotice(['NVDA'])).toBe('You already hold NVDA, so it was left as it is. Change it in Portfolio.');
    expect(alreadyHeldNotice(['NVDA', 'AMD'])).toBe('You already hold NVDA, AMD, so they were left as they are. Change them in Portfolio.');
  });
});

describe('a second run\'s money answer over the saved one (Lyra-comms, 21 Dec)', () => {
  const SAVED = { baseCurrency: 'NZD', cashAvailable: 25000, monthlyContribution: 500, maxPositionSizePct: 10, simulationEnabled: true, defaultTradeAmount: 1000, primaryOutcome: 'portfolio_growth' };

  it('keeps only what this run answered: figures, an outcome, the switch turned on, a currency other than AUD', () => {
    expect(answeredCapital(undefined)).toEqual({});
    expect(answeredCapital({ baseCurrency: 'AUD', simulationEnabled: false })).toEqual({});
    expect(answeredCapital({ baseCurrency: 'AUD', cashAvailable: 0, primaryOutcome: 'dividend_income' })).toEqual({ cashAvailable: 0, primaryOutcome: 'dividend_income' });
    expect(answeredCapital({ baseCurrency: 'USD', simulationEnabled: true, defaultTradeAmount: 250 })).toEqual({ baseCurrency: 'USD', simulationEnabled: true, defaultTradeAmount: 250 });
  });

  it('a figure answered replaces its saved value, and every figure not touched survives', () => {
    expect(mergeCapital(SAVED, { baseCurrency: 'AUD', cashAvailable: 30000 })).toEqual({ ...SAVED, cashAvailable: 30000 });
  });

  it('the AUD the form fills in never replaces a saved currency, but fills one never saved', () => {
    expect(mergeCapital(SAVED, { baseCurrency: 'AUD', monthlyContribution: 900 })?.baseCurrency).toBe('NZD');
    expect(mergeCapital({ cashAvailable: 25000 }, { baseCurrency: 'AUD', monthlyContribution: 900 })).toEqual({ baseCurrency: 'AUD', cashAvailable: 25000, monthlyContribution: 900 });
    expect(mergeCapital(SAVED, { baseCurrency: 'USD', cashAvailable: 1 })?.baseCurrency).toBe('USD');
  });

  it('a currency settled against the saved one is the one on screen, so an AUD in it does replace NZD', () => {
    expect(mergeCapital(SAVED, { baseCurrency: 'AUD', cashAvailable: 5000 }, true)).toEqual({ ...SAVED, baseCurrency: 'AUD', cashAvailable: 5000 });
    expect(mergeCapital(SAVED, { baseCurrency: 'NZD', cashAvailable: 5000 }, true)?.baseCurrency).toBe('NZD');
    expect(mergeCapital(SAVED, { cashAvailable: 5000 }, true)?.baseCurrency).toBe('NZD');
  });

  it('with nothing saved, this run\'s answer is taken as it is', () => {
    expect(mergeCapital(undefined, { baseCurrency: 'AUD', cashAvailable: 5000 })).toEqual({ baseCurrency: 'AUD', cashAvailable: 5000 });
  });
});

describe('money figures blanked on a visit', () => {
  const opened = { baseCurrency: 'NZD', cashAvailable: 25000.5, monthlyContribution: 500, maxPositionSizePct: 10 };

  it('are the ones there when the question opened and empty now, never one left blank before', () => {
    expect(clearedFigures(opened, { ...opened, cashAvailable: undefined })).toEqual(['cashAvailable']);
    expect(clearedFigures(opened, { baseCurrency: 'NZD' })).toEqual(['cashAvailable', 'monthlyContribution', 'maxPositionSizePct']);
    expect(clearedFigures(opened, { ...opened, cashAvailable: 0 })).toEqual([]);
    expect(clearedFigures(undefined, { cashAvailable: undefined })).toEqual([]);
  });

  it('are named with the figure still saved, in the currency it is saved in', () => {
    expect(notCleared(['cashAvailable'], opened)).toBe('That did not save, so cash available is still NZ$25,000.50 - check your connection and tap Done again.');
    expect(notCleared(['cashAvailable', 'monthlyContribution', 'maxPositionSizePct'], opened)).toBe(
      'That did not save, so cash available is still NZ$25,000.50, the amount added each month is still NZ$500 and maximum position size is still 10% - check your connection and tap Done again.',
    );
  });
});
