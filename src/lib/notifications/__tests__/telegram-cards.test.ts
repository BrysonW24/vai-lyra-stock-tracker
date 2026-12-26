/**
 * The short Telegram messages, read as a person receives them: the composed text and the button
 * under it. The layouts are the approved ones in the Telegram mockup of 15 Dec 2026.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dispatchNotificationEvent, sweepNotifications } from '../dispatch';
import { openKeyboard } from '../telegram-actions';
import { telegramCard } from '../telegram-cards';
import { buildTelegramTextForEvent } from '../telegram-templates';
import type { NotificationEvent } from '../types';
import { fakeSupabase, type Row } from './fake-supabase';

const event = (over: Partial<NotificationEvent>): NotificationEvent => ({
  id: 'e1',
  type: 'watchlist_price_move',
  severity: 'medium',
  userId: 'u1',
  triggerReason: 'TXN closed the hour at US$168.40, below the US$170.00 level you set on 2 December.',
  title: 'TXN: your level',
  body: 'TXN closed the hour at US$168.40, below the US$170.00 level you set on 2 December.',
  evidenceRefs: [],
  relatedEntityType: 'symbol',
  relatedEntityId: 'TXN',
  url: '/watchlist',
  relevanceScore: 95,
  dedupeKey: 'reader_level:TXN:below:170.00:2026-12-14',
  idempotencyKey: 'i1',
  createdAt: '2026-12-14T21:45:00.000Z',
  ...over,
});

// The hour that was read: 3:30pm in New York on Monday 14 December, already Tuesday morning in Sydney.
const READ = '2026-12-14T20:30:00+00:00';

const level = (over: Partial<NotificationEvent> = {}, figures: Record<string, unknown> = {}) =>
  buildTelegramTextForEvent(event({ payload: { target_price: 170, current_price: 168.4, target_price_set_at: '2026-12-02T03:00:00Z', candle_time: READ, ...figures }, ...over }));

const holding = (figures: Record<string, unknown>, over: Partial<NotificationEvent> = {}) =>
  buildTelegramTextForEvent(
    event({
      type: 'portfolio_price_move',
      severity: 'high',
      title: 'TXN portfolio price move down 10',
      body: 'Portfolio holding TXN moved -10.4% from cost basis, crossing -10%.',
      triggerReason: 'Portfolio holding TXN moved -10.4% from cost basis, crossing -10%.',
      url: '/portfolio',
      dedupeKey: 'portfolio_price_move:TXN:down:10',
      payload: { candle_time: READ, ...figures },
      ...over,
    }),
  );

const watched = (figures: Record<string, unknown>, over: Partial<NotificationEvent> = {}) =>
  buildTelegramTextForEvent(
    event({
      title: 'MU watchlist price move up 10',
      body: 'Watchlist item MU moved 11.2% from its add-time price, crossing +10%.',
      triggerReason: 'Watchlist item MU moved 11.2% from its add-time price, crossing +10%.',
      relatedEntityId: 'MU',
      dedupeKey: 'watchlist_price_move:MU:up:10',
      payload: { candle_time: READ, ...figures },
      ...over,
    }),
  );

// The words every card with a score or a strong setup carries, as the contract has them.
const UNTESTED = 'A reading list: not yet shown to beat the average stock.';
// And the one a card says once when it prints a score, which is the hourly scan's.
const HOURLY = "Scores here are from hourly prices.\nThe app's score uses daily prices, so the two can differ.";

describe('a level the reader set, crossed', () => {
  it('reads as the approved message: what happened, the company, the price, their own level', () => {
    expect(level()).toBe(
      [
        '<b>Fell below your US$170 level</b>',
        '<b>Texas Instruments</b> (TXN) · chips',
        '',
        '🔻 <b>US$168.40</b> at the hourly close, Mon 14 Dec',
        'You set US$170.00 on 2 Dec.',
        '<i>Research, not advice.</i>',
      ].join('\n'),
    );
  });

  it('says a rise the same way, and keeps the cents of a level that has them', () => {
    const text = level({ dedupeKey: 'reader_level:TXN:above:170.50:2026-12-14' }, { target_price: 170.5, current_price: 171.05 });
    expect(text).toContain('<b>Rose above your US$170.50 level</b>');
    expect(text).toContain('🔺 <b>US$171.05</b> at the hourly close, Mon 14 Dec');
    expect(text).toContain('You set US$170.50 on 2 Dec.');
  });

  it('gives the day in Sydney, with the year once it is not this one, and no day when none is held', () => {
    // 2pm UTC on 1 December is already 2 December in Sydney.
    expect(level({}, { target_price_set_at: '2026-12-01T14:00:00Z' })).toContain('You set US$170.00 on 2 Dec.');
    expect(level({}, { target_price_set_at: '2025-11-20T03:00:00Z' })).toContain('You set US$170.00 on 20 Nov 2025.');
    expect(level({}, { target_price_set_at: null })).toContain('You set US$170.00.\n');
    expect(level({}, { target_price_set_at: 'not a date' })).toContain('You set US$170.00.\n');
  });

  it('names Australian dollars for an ASX name, and never calls an unknown currency dollars', () => {
    const asx = level({ relatedEntityId: 'CBA.AX', dedupeKey: 'reader_level:CBA.AX:below:120.00:2026-12-14' }, { target_price: 120, current_price: 119.5 });
    expect(asx).toContain('<b>Fell below your A$120 level</b>');
    expect(asx).toContain('<b>A$119.50</b>');
    const london = level({ relatedEntityId: 'ZZZ.L', dedupeKey: 'reader_level:ZZZ.L:below:120.00:2026-12-14' }, { target_price: 120, current_price: 119.5 });
    expect(london).toContain('119.50 (currency not known)');
    expect(london).not.toContain('$');
  });

  it('names the day of the reading on the name\'s own exchange, so an alert held overnight never reads as now', () => {
    // Quiet hours held this one: it is sent on Tuesday evening in Sydney, a day after the reading.
    const held = level({ createdAt: '2026-12-15T09:30:00.000Z' });
    expect(held).toContain('at the hourly close, Mon 14 Dec');
    expect(held).not.toMatch(/\bnow\b|\blast\b/i);
    // An Australian name's day is Sydney's: 2:00pm on Tuesday 15 December.
    const asx = level({ relatedEntityId: 'CBA.AX', dedupeKey: 'reader_level:CBA.AX:below:120.00:2026-12-15' }, { target_price: 120, current_price: 119.5, candle_time: '2026-12-15T03:00:00+00:00' });
    expect(asx).toContain('<b>A$119.50</b> at the hourly close, Tue 15 Dec');
    // The year is said once it is not the year the message is sent in.
    expect(level({ createdAt: '2027-01-01T22:00:00.000Z' }, { candle_time: '2026-12-31T20:30:00+00:00' })).toContain('at the hourly close, Thu 31 Dec 2026');
  });

  it('keeps a note about the level on a line of its own', () => {
    expect(level({}, { level_note: 'Your level was US$340.00 before the 2-for-1 split.' })).toContain(
      'You set US$170.00 on 2 Dec.\nYour level was US$340.00 before the 2-for-1 split.\n<i>Research, not advice.</i>',
    );
  });

  it('keeps the older message when the figures were not stored with the event', () => {
    for (const payload of [undefined, {}, { target_price: 170, candle_time: READ }, { target_price: '170', current_price: 168.4, candle_time: READ }, { target_price: 170, current_price: 168.4 }, { target_price: 170, current_price: 168.4, candle_time: 'not a time' }]) {
      const text = buildTelegramTextForEvent(event({ payload }));
      expect(text).toContain('📍 <b>Your level</b>');
      expect(text).toContain('TXN closed the hour at US$168.40, below the US$170.00 level you set on 2 December.');
    }
  });
});

describe('a holding that has moved from what was paid', () => {
  it('reads as the approved message', () => {
    expect(holding({ current_move_pct: -10.4, threshold_pct: -10, current_price: 168.4 })).toBe(
      [
        '<b>10% under what you paid</b>',
        '<b>Texas Instruments</b> (TXN) · chips',
        '',
        '🔻 <b>-10.4%</b> since you bought',
        'Price US$168.40 at the hourly close, Mon 14 Dec.',
        '<i>Research, not advice.</i>',
      ].join('\n'),
    );
  });

  it('says a gain the same way, with the move it has reached and not only the step it crossed', () => {
    const text = holding({ current_move_pct: 23.6, threshold_pct: 10, current_price: 204.1 });
    expect(text).toContain('<b>24% over what you paid</b>');
    expect(text).toContain('🔺 <b>+23.6%</b> since you bought');
  });

  it('says so when lots with no cost saved are left out of the figure', () => {
    expect(holding({ current_move_pct: -10.4, current_price: 168.4, uncosted_lots: true })).toContain(
      'Price US$168.40 at the hourly close, Mon 14 Dec.\nLots with no cost saved are not in this figure.\n<i>Research, not advice.</i>',
    );
    expect(holding({ current_move_pct: -10.4, current_price: 168.4, uncosted_lots: false })).not.toContain('no cost saved');
  });

  it('still names the day when no price came with the move', () => {
    expect(holding({ current_move_pct: -10.4, current_price: null })).toContain('🔻 <b>-10.4%</b> since you bought\nAt the hourly close, Mon 14 Dec.\n<i>Research, not advice.</i>');
  });

  it('keeps the older message for a move stored with no time for its reading', () => {
    const text = holding({ current_move_pct: -10.4, current_price: 168.4, candle_time: undefined });
    expect(text).toContain('TXN portfolio price move down 10');
    expect(text).not.toContain('what you paid');
  });

  it('keeps the older message when the move was not stored with the event', () => {
    const text = holding({ threshold_pct: -10 });
    expect(text).toContain('TXN portfolio price move down 10');
    expect(text).toContain('Portfolio holding TXN moved -10.4% from cost basis, crossing -10%.');
  });
});

describe('a watched name that has moved since it was added', () => {
  it('reads as the approved message', () => {
    expect(watched({ current_move_pct: 11.2, threshold_pct: 10, current_price: 98.4 })).toBe(
      ['<b>Up 11% since you added it</b>', '<b>Micron Technology</b> (MU) · memory chips', '', '🔺 <b>+11.2%</b> since you started watching', 'At the hourly close, Mon 14 Dec.', '<i>Research, not advice.</i>'].join('\n'),
    );
  });

  it('says a fall the same way', () => {
    const text = watched({ current_move_pct: -5.3, threshold_pct: -5 });
    expect(text).toContain('<b>Down 5% since you added it</b>');
    expect(text).toContain('🔻 <b>-5.3%</b> since you started watching');
  });
});

const followup = (figures: Record<string, unknown>, over: Partial<NotificationEvent> = {}) =>
  buildTelegramTextForEvent(
    event({
      type: 'signal_followup',
      title: 'ADBE follow-up: +4.1% in 5 days',
      body: 'ADBE strong setup from 2026-12-07 (score 78): +4.1% after 5 trading days.',
      triggerReason: '5-day horizon resolved for the strong_setup signal from 2026-12-07T20:00:00+00:00',
      relatedEntityId: 'ADBE',
      url: '/tickers/ADBE',
      dedupeKey: 'signal_followup:ADBE:2026-12-07T20:00:00+00:00',
      payload: { signal_candle_time: '2026-12-07T20:00:00+00:00', ...figures },
      ...over,
    }),
  );

const setup = (figures: Record<string, unknown> = {}, over: Partial<NotificationEvent> = {}) =>
  event({
    type: 'signal_alert',
    severity: 'high',
    title: 'ADBE strong setup',
    body: 'Score 78/100 (+9), RSI 41, MACD hist -0.12, vol 1.3x, setup open',
    triggerReason: 'New strong setup.',
    relatedEntityId: 'ADBE',
    url: '/tickers/ADBE',
    dedupeKey: 'signal_alert:ADBE:strong_setup:2026-12-14',
    payload: { reason: 'New strong setup.', signal_score: 78.2, score_delta: 9.4, close: 412.3, day_change_pct: 3.41, session_closed: false, candle_time: '2026-12-14T19:30:00+00:00', company_name: 'Adobe Inc.', category: 'software', rsi_14: 41, ...figures },
    ...over,
  });

describe('a new strong setup', () => {
  it('says what was read and the figures, and nothing about what to do', () => {
    const text = buildTelegramTextForEvent(setup());
    expect(text).toBe(
      [
        '<b>Turning up after a fall</b>',
        '<b>Adobe</b> (ADBE) · design software',
        '',
        '🔺 <b>US$412.30, +3.4% on the day</b>',
        'Setup score 78 out of 100, up 9.',
        HOURLY,
        UNTESTED,
        '<i>Reading of Mon 14 Dec · Research, not advice.</i>',
      ].join('\n'),
    );
    expect(text).not.toMatch(/\b(buy|sell|add|trim|should|review)\b/i);
  });

  it('says a fall on the day, no figure when the day move is not known, and close only at the last reading of the day', () => {
    expect(buildTelegramTextForEvent(setup({ day_change_pct: -0.62 }))).toContain('🔻 <b>US$412.30, -0.6% on the day</b>');
    expect(buildTelegramTextForEvent(setup({ day_change_pct: undefined }))).toContain('\n<b>US$412.30</b>\nSetup score');
    expect(buildTelegramTextForEvent(setup({ session_closed: true, candle_time: '2026-12-14T20:30:00+00:00' }))).toContain('<i>Mon 14 Dec close · Research, not advice.</i>');
  });

  it('says a score that fell or did not change as it is, and leaves out a price it was not given', () => {
    expect(buildTelegramTextForEvent(setup({ score_delta: -3.6 }))).toContain('Setup score 78 out of 100, down 4.');
    expect(buildTelegramTextForEvent(setup({ score_delta: null }))).toContain('Setup score 78 out of 100.');
    expect(buildTelegramTextForEvent(setup({ score_delta: 0.3 }))).toContain('Setup score 78 out of 100.');
    expect(buildTelegramTextForEvent(setup({ close: null })).split('\n')).toEqual([
      '<b>Turning up after a fall</b>',
      '<b>Adobe</b> (ADBE) · design software',
      '',
      'Setup score 78 out of 100, up 9.',
      ...HOURLY.split('\n'),
      UNTESTED,
      '<i>Reading of Mon 14 Dec · Research, not advice.</i>',
    ]);
  });

  it('names a company Lyra has no words for by the name on the alert, and dates the reading by the exchange’s own day', () => {
    // 11:30pm UTC on the 14th is the 15th in Sydney, where this share trades.
    const text = buildTelegramTextForEvent(setup({ company_name: 'Zeta Minerals', close: 2.15, candle_time: '2026-12-14T23:30:00+00:00' }, { relatedEntityId: 'ZZM.AX', dedupeKey: 'signal_alert:ZZM.AX:strong_setup:2026-12-15' }));
    expect(text.split('\n').slice(0, 2)).toEqual(['<b>Turning up after a fall</b>', '<b>Zeta Minerals</b> (ZZM.AX)']);
    expect(text).toContain('🔺 <b>A$2.15, +3.4% on the day</b>');
    expect(text).toContain('<i>Reading of Tue 15 Dec · Research, not advice.</i>');
  });

  it('keeps the longer look for the other signal alerts and for a setup with no score', () => {
    for (const kind of ['score_jump', 'watchlist_upgrade', 'signal_invalidated']) {
      expect(buildTelegramTextForEvent(setup({}, { dedupeKey: `signal_alert:ADBE:${kind}:2026-12-14` }))).not.toContain('Turning up after a fall');
    }
    expect(buildTelegramTextForEvent(setup({ signal_score: null }))).not.toContain('Turning up after a fall');
  });
});

describe('which prices a printed score is from', () => {
  const times = (text: string) => text.split(HOURLY.replace("'", '&#39;')).length + text.split(HOURLY).length - 2;
  const digestText = (body: string) =>
    buildTelegramTextForEvent(event({ type: 'daily_digest', title: 'Today', body, triggerReason: 'Scheduled daily digest', relatedEntityType: undefined, relatedEntityId: undefined, dedupeKey: 'daily_digest:u1:x', payload: {} }));

  it('is said once in every signal alert with a score, short or long', () => {
    expect(times(buildTelegramTextForEvent(setup()))).toBe(1);
    for (const kind of ['score_jump', 'watchlist_upgrade', 'signal_invalidated']) {
      expect(times(buildTelegramTextForEvent(setup({}, { dedupeKey: `signal_alert:ADBE:${kind}:2026-12-14` })))).toBe(1);
    }
  });

  it('is said once in a digest however many scores it lists, and not when it lists none', () => {
    expect(times(digestText('Top setups: ADBE 78/100 (+9), SWKS 74/100, TXN 71/100.'))).toBe(1);
    expect(times(digestText('No active setups right now.'))).toBe(0);
  });

  it('is not said where no score is printed, or where the figure is not the scan’s', () => {
    expect(times(buildTelegramTextForEvent(event({ payload: { target_price: 170, current_price: 168.4, candle_time: '2026-12-14T19:30:00+00:00' } })))).toBe(0);
    expect(times(buildTelegramTextForEvent(event({ type: 'paper_fill', title: 'Practice order filled', body: 'ADBE, score 78', dedupeKey: 'paper_fill:x', payload: {} })))).toBe(0);
  });

  it('keeps a long alert inside Telegram’s limit, with the line in it', () => {
    const text = buildTelegramTextForEvent(setup({}, { dedupeKey: 'signal_alert:ADBE:score_jump:2026-12-14', body: `Score 78/100 (+9), ${'x'.repeat(6000)}` }));
    expect(text.length).toBeLessThanOrEqual(4096);
    expect(times(text)).toBe(1);
  });
});

describe('five days after a setup', () => {
  it('reads as the approved message, with the day of the US session the setup was on', () => {
    expect(followup({ return_5d: 4.1, cohort_setups: 6, cohort_rose: 4, cohort_median_pct: 1, cohort_win_threshold_pct: 0.3 })).toBe(
      [
        '<b>Rose in the 5 days after its setup</b>',
        '<b>Adobe</b> (ADBE) · design software',
        '',
        '🔺 <b>+4.1%</b> in 5 trading days',
        '4 of 6 similar setups rose more than 0.3% in 5 trading days.',
        UNTESTED,
        '<i>Setup of 7 Dec · Research, not advice.</i>',
      ].join('\n'),
    );
  });

  // The same lines are asserted of the longer message in tests/test_outcome_job.py.
  it.each([
    [1, 1, 0.4, 'The one similar setup rose more than 0.3% in 5 trading days.'],
    [1, 0, 0.3, 'The one similar setup did not rise more than 0.3% in 5 trading days.'],
    [6, 4, 1, '4 of 6 similar setups rose more than 0.3% in 5 trading days.'],
    [19, 19, 1, '19 of 19 similar setups rose more than 0.3% in 5 trading days.'],
    [41, 26, 3.2, '26 of 41 similar setups (63%) rose more than 0.3% in 5 trading days.\nThe middle one moved +3.2%.'],
    [20, 0, -0.04, '0 of 20 similar setups (0%) rose more than 0.3% in 5 trading days.\nThe middle one moved 0.0%.'],
  ])('gives the real count of %i similar setups, %i of them up', (cohort_setups, cohort_rose, cohort_median_pct, line) => {
    expect(followup({ return_5d: 4.1, cohort_setups, cohort_rose, cohort_median_pct, cohort_win_threshold_pct: 0.3 })).toContain(`\n${line}\n`);
  });

  it('says nothing of similar setups with none measured, or from an older alert that held a rate and no count', () => {
    expect(followup({ return_5d: 4.1 })).not.toContain('imilar setup');
    expect(followup({ return_5d: 4.1, cohort_sample_size: 41, cohort_win_rate: 63, cohort_win_threshold_pct: 0.3 })).not.toContain('imilar setup');
  });

  it('gives the setup the day of its own exchange, whatever day it is in UTC or Sydney', () => {
    // The first hour in Sydney on Tuesday 8 December is still Monday in UTC.
    const asx = followup({ return_5d: 4.1, signal_candle_time: '2026-12-07T23:00:00+00:00' }, { relatedEntityId: 'CBA.AX', dedupeKey: 'signal_followup:CBA.AX:2026-12-07T23:00:00+00:00' });
    expect(asx).toContain('Setup of 8 Dec');
    expect(followup({ return_5d: 4.1 })).toContain('Setup of 7 Dec');
  });

  it('says a fall and a flat result the same way, and leaves similar setups out when there are too few', () => {
    const fell = followup({ return_5d: -2.26 });
    expect(fell).toContain('<b>Fell in the 5 days after its setup</b>');
    expect(fell).toContain(`🔻 <b>-2.3%</b> in 5 trading days\n${UNTESTED}\n<i>Setup of 7 Dec`);
    const flat = followup({ return_5d: 0.04 });
    expect(flat).toContain('<b>Flat in the 5 days after its setup</b>');
    expect(flat).toContain('\n<b>0.0%</b> in 5 trading days');
  });

  it('keeps the older message when the return was not stored', () => {
    expect(followup({ return_5d: null })).toContain('ADBE follow-up: +4.1% in 5 days');
  });
});

describe('a year of holding coming up', () => {
  const year = (figures: Record<string, unknown>) =>
    buildTelegramTextForEvent(
      event({
        type: 'cgt_anniversary',
        title: 'TXN reaches 12 months held in 30 days',
        body: 'TXN reaches its 12-month anniversary on 14 Jan 2027, 30 days from now; it counts as held 12 months from the day after.',
        triggerReason: 'TXN purchase date + 365 days = 2027-01-14 (30 days away)',
        url: '/portfolio',
        dedupeKey: 'cgt_anniversary:u1:p1:30d',
        payload: figures,
      }),
    );

  it('reads as the approved message', () => {
    expect(year({ band: '30d', anniversary: '2027-01-14', days_left: 30, gain_pct: 12.4 })).toBe(
      [
        '<b>One year of holding, in 30 days</b>',
        '<b>Texas Instruments</b> (TXN) · chips',
        '',
        '<b>14 January 2027</b>',
        'Counts as held over a year from the day after.',
        'Gains on shares held over a year can be taxed at half.',
        '<i>Not tax advice; check with your accountant · Research, not advice.</i>',
      ].join('\n'),
    );
  });

  it('counts one day and the day itself in plain words', () => {
    expect(year({ anniversary: '2027-01-14', days_left: 1 })).toContain('<b>One year of holding, in 1 day</b>');
    const today = year({ anniversary: '2027-01-14', days_left: 0 });
    expect(today).toContain('<b>One year of holding, today</b>');
    // On the day itself a sale would still be a day early.
    expect(today).toContain('<b>14 January 2027</b>\nCounts as held over a year from the day after.\n');
  });

  it('keeps the older message without the date or the days left', () => {
    for (const figures of [{ anniversary: '2027-01-14' }, { days_left: 30 }, { anniversary: '14 Jan 2027', days_left: 30 }]) {
      expect(year(figures)).toContain('TXN reaches 12 months held in 30 days');
    }
  });
});

describe('a central-bank day', () => {
  const rates = (figures: Record<string, unknown>) =>
    buildTelegramTextForEvent(
      event({
        type: 'macro_event',
        title: 'RBA decision day: announcement 2:30pm AEST',
        body: 'The Reserve Bank announces its cash rate decision this afternoon.',
        triggerReason: 'Seeded macro calendar',
        relatedEntityId: 'MACRO',
        url: '/calendar',
        dedupeKey: 'macro_event:x:u1:2026-12-08',
        payload: figures,
      }),
    );

  it('says a decision day in Sydney time, with no ticker beside it', () => {
    expect(rates({ kind: 'rba_prebrief' })).toBe(
      ['<b>The Reserve Bank decides on rates today</b>', '', '<b>2:30pm Sydney</b>', 'It can move the value of US shares in Australian dollars.', '<i>Source: RBA · Research, not advice.</i>'].join('\n'),
    );
  });

  it('says the result and what the dollar did since the announcement', () => {
    expect(rates({ kind: 'rba_decision', action: 'held', rate_pct: 3.6, aud_before: 0.65, aud_after: 0.6526 })).toBe(
      [
        '<b>Interest rates stay at 3.60%</b>',
        '',
        '🔺 <b>Australian dollar +0.4%</b>',
        'US shares are worth about 0.4% less in Australian dollars.',
        '<i>Source: RBA · Research, not advice.</i>',
      ].join('\n'),
    );
    const cut = rates({ kind: 'rba_decision', action: 'cut', rate_pct: 3.35, aud_before: 0.65, aud_after: 0.6461 });
    expect(cut).toContain('<b>Interest rates cut to 3.35%</b>');
    expect(cut).toContain('🔻 <b>Australian dollar -0.6%</b>\nUS shares are worth about 0.6% more in Australian dollars.');
    expect(rates({ kind: 'rba_decision', action: 'raised', rate_pct: 3.85 })).toBe('<b>Interest rates raised to 3.85%</b>\n\n<i>Source: RBA · Research, not advice.</i>');
    expect(rates({ kind: 'rba_decision', action: 'held', rate_pct: 3.6, aud_before: 0.65, aud_after: 0.6501 })).toContain('The Australian dollar has not moved since the announcement.');
  });

  it('quotes no rate when the statement could not be read', () => {
    const text = rates({ kind: 'rba_decision', action: null, rate_pct: null });
    expect(text).toContain('RBA decision day: announcement 2:30pm AEST');
    expect(text).not.toContain('Interest rates');
  });

  it('says the US decision, the meeting notes and the chart pack', () => {
    expect(rates({ kind: 'fomc_after' })).toBe(
      ['<b>The US central bank decided overnight</b>', '', 'It affects the price of growth shares.', '<i>Source: Federal Reserve · Research, not advice.</i>'].join('\n'),
    );
    expect(rates({ kind: 'rba_minutes' })).toBe(['<b>Reserve Bank meeting notes out today</b>', '', '<b>11:30am Sydney</b>', '<i>Source: RBA · Research, not advice.</i>'].join('\n'));
    expect(rates({ kind: 'rba_chart_pack' })).toContain('<b>Reserve Bank chart pack out today</b>');
  });

  it('keeps the older message for a kind it has no short message for', () => {
    expect(rates({ kind: 'something_new' })).toContain('RBA decision day: announcement 2:30pm AEST');
  });
});

describe('a practice order', () => {
  const intent = { id: 'intent-1', symbol: 'ADBE', side: 'buy', quantity: 5 };
  const practice = (type: NotificationEvent['type'], figures: Record<string, unknown>) =>
    buildTelegramTextForEvent(
      event({
        type,
        severity: 'high',
        title: 'ADBE paper approval required',
        body: 'BUY 5 ADBE is waiting for approval.',
        triggerReason: 'The deterministic paper-bot risk gate passed and manual approval is required.',
        relatedEntityType: 'order_intent',
        relatedEntityId: 'intent-1',
        url: '/paper-bot',
        dedupeKey: 'paper:intent-1',
        payload: figures,
      }),
    );

  it('waiting for the reader: says which way, how many, and that nothing happens until they approve', () => {
    expect(practice('paper_approval_required', { intent })).toBe(
      [
        '<b>A practice order is waiting for you</b>',
        '<b>Adobe</b> (ADBE) · design software',
        '',
        'A buy order for 5 shares, practice money only.',
        'Nothing happens until you approve it.',
        '<i>Practice account · Research, not advice.</i>',
      ].join('\n'),
    );
    expect(practice('paper_approval_required', { intent: { ...intent, side: 'sell', quantity: 1 } })).toContain('A sell order for 1 share, practice money only.');
  });

  it('filled: says the price with its currency, to the cent', () => {
    expect(practice('paper_fill', { intent, fill: { symbol: 'ADBE', side: 'buy', quantity: 5, fillPrice: 412.3 } })).toBe(
      ['<b>Your practice order filled</b>', '<b>Adobe</b> (ADBE) · design software', '', '<b>Bought 5 shares at US$412.30</b>', '<i>Practice money only · Research, not advice.</i>'].join('\n'),
    );
    expect(practice('paper_fill', { fill: { symbol: 'ADBE', side: 'sell', quantity: 2, fillPrice: 410 } })).toContain('<b>Sold 2 shares at US$410.00</b>');
  });

  it('blocked: says a safety check failed and nothing happened, in no builder words', () => {
    const text = practice('risk_blocked', { intent });
    expect(text).toBe(
      ['<b>A practice order was blocked</b>', '<b>Adobe</b> (ADBE) · design software', '', 'A safety check failed, so nothing happened.', '<i>Practice account · Research, not advice.</i>'].join('\n'),
    );
    expect(text).not.toMatch(/deterministic|risk engine|intent/i);
  });

  it('promises only the page it opens: the order and its checks are kept in the tab that made them', () => {
    const orders: Array<[NotificationEvent['type'], Record<string, unknown>]> = [
      ['paper_approval_required', { intent }],
      ['risk_blocked', { intent }],
      ['paper_fill', { fill: { ...intent, fillPrice: 412.3 } }],
    ];
    for (const [type, payload] of orders) {
      expect(telegramCard(event({ type, relatedEntityType: 'order_intent', relatedEntityId: 'intent-1', dedupeKey: 'paper:intent-1', payload }))!.button).toEqual({ label: 'Open practice account', path: '/paper-bot' });
    }
  });

  it('keeps the older message when the order did not come with the event', () => {
    for (const figures of [{}, { intent: { symbol: 'ADBE', side: 'buy' } }, { intent: { ...intent, side: 'hold' } }, { intent: { ...intent, quantity: 0 } }]) {
      expect(practice('paper_approval_required', figures)).toContain('ADBE paper approval required');
    }
    expect(practice('paper_fill', { fill: { symbol: 'ADBE', side: 'buy', quantity: 5 } })).toContain('ADBE paper approval required');
  });
});

describe('a review of the reader\'s own holdings', () => {
  const review = (type: NotificationEvent['type'], figures: Record<string, unknown>) =>
    buildTelegramTextForEvent(
      event({
        type,
        title: 'November 2026 review: portfolio +6.1%',
        body: 'Portfolio return: +6.1% across 4 measured positions.\nBest: ADBE +12.4%. Toughest: TXN -3.0%.',
        triggerReason: 'Scheduled monthly review',
        relatedEntityType: undefined,
        relatedEntityId: undefined,
        url: '/portfolio',
        dedupeKey: 'monthly_review:u1:2026-11',
        payload: figures,
      }),
    );
  const month = { period: '2026-11', period_label: 'November 2026', performance_pct: 6.1, positions_measured: 4, best: { symbol: 'ADBE', pct: 12.4 }, worst: { symbol: 'TXN', pct: -3 } };

  it('a month reads as the approved message: the return, the best and the hardest name, how many were measured', () => {
    expect(review('monthly_review', month)).toBe(
      [
        '<b>November: your shares rose 6.1%</b>',
        '',
        '🔺 <b>Adobe</b> (ADBE, design software) +12.4% · best',
        '🔻 <b>Texas Instruments</b> (TXN, chips) -3.0% · hardest',
        '<i>4 shares measured · Research, not advice.</i>',
      ].join('\n'),
    );
  });

  it('a quarter and a year lead with their own words', () => {
    expect(review('quarterly_review', { ...month, period_label: 'Q4 2026', performance_pct: 9.8 }).split('\n')[0]).toBe('<b>Last 3 months: up 9.8%</b>');
    expect(review('yearly_review', { ...month, period_label: '2026', performance_pct: 18.3 }).split('\n')[0]).toBe('<b>Your 2026: up 18.3%</b>');
  });

  it('says a fall and a flat period as plainly as a rise', () => {
    expect(review('monthly_review', { ...month, performance_pct: -2.14 }).split('\n')[0]).toBe('<b>November: your shares fell 2.1%</b>');
    expect(review('monthly_review', { ...month, performance_pct: 0.02 }).split('\n')[0]).toBe('<b>November: your shares were flat</b>');
    expect(review('yearly_review', { ...month, period_label: '2026', performance_pct: -4 }).split('\n')[0]).toBe('<b>Your 2026: down 4.0%</b>');
  });

  it('names one holding without calling it best, and counts it as one share', () => {
    const text = review('monthly_review', { ...month, positions_measured: 1, worst: null });
    expect(text).toContain('\n🔺 <b>Adobe</b> (ADBE, design software) +12.4%\n<i>1 share measured · Research, not advice.</i>');
  });

  it('says what the return leaves out, so the figure is never read as the whole book', () => {
    const text = review('monthly_review', { ...month, positions_skipped: 2, left_out: '1 position left out - no cost saved' });
    expect(text).toContain('· hardest\n2 left out with no stored prices.\n1 position left out - no cost saved.\n<i>4 shares measured');
  });

  it('uses the words stored with the event for a name the app ships none for', () => {
    const text = review('monthly_review', { ...month, best: { symbol: 'QQZZ', pct: 5 }, ticker_words: { QQZZ: { name: 'Quartz Co', what: 'mining' } } });
    expect(text).toContain('🔺 <b>Quartz Co</b> (QQZZ, mining) +5.0% · best');
    expect(review('monthly_review', { ...month, best: { symbol: 'QQZZ', pct: 5 } })).toContain('🔺 <b>QQZZ</b> +5.0% · best');
  });

  it('keeps the older message when there is no return to show', () => {
    for (const figures of [{ period_label: 'November 2026', positions_measured: 0 }, { period_label: 'November 2026', performance_pct: 6.1 }, { performance_pct: 6.1, positions_measured: 4 }]) {
      expect(review('monthly_review', figures)).toContain('November 2026 review: portfolio +6.1%');
    }
  });
});

describe('the daily digest', () => {
  const digest = (figures: Record<string, unknown>) =>
    buildTelegramTextForEvent(
      event({
        type: 'daily_digest',
        title: '2 strong setups and 5 to watch today',
        body: 'Scanner today: 38 symbols scored, 2 strong setups, 5 watchlist setups, 0 alerts sent.\nTop setups: ADBE 78/100 (+9), SWKS 74/100.',
        triggerReason: 'Scheduled daily digest for Tuesday 15 December',
        relatedEntityType: undefined,
        relatedEntityId: undefined,
        url: '/radar',
        dedupeKey: 'daily_digest:u1:2026-12-15',
        payload: figures,
      }),
    );
  const day = {
    strong_setups: 2,
    watchlist_setups: 5,
    alerts_sent: 0,
    session_date: '2026-12-14',
    session_closed: true,
    strong_names: [
      { symbol: 'ADBE', day_change_pct: 3.41, day: '2026-12-14' },
      { symbol: 'TXN', day_change_pct: 1.1, day: '2026-12-14' },
    ],
  };

  it('reads as the approved message: how many are turning up, each by name with its day, how many are forming', () => {
    expect(digest(day)).toBe(
      [
        '<b>2 names look like they are turning up</b>',
        '',
        '🔺 <b>Adobe</b> (ADBE, design software) +3.4%',
        '🔺 <b>Texas Instruments</b> (TXN, chips) +1.1%',
        '5 more are forming.',
        UNTESTED,
        '<i>Mon 14 Dec close · Research, not advice.</i>',
      ].join('\n'),
    );
  });

  it('says one name, a fall on the day, and the names it has no room for', () => {
    const one = digest({ ...day, strong_setups: 1, watchlist_setups: 1, strong_names: [{ symbol: 'ADBE', day_change_pct: -0.62, day: '2026-12-14' }] });
    expect(one.split('\n').slice(0, 4)).toEqual(['<b>1 name looks like it is turning up</b>', '', '🔻 <b>Adobe</b> (ADBE, design software) -0.6%', '1 more is forming.']);
    expect(digest({ ...day, strong_setups: 6 })).toContain(`+1.1%\n4 more like these, and 5 more are forming.\n${UNTESTED}\n<i>`);
    expect(digest({ ...day, strong_setups: 6, watchlist_setups: 0 })).toContain(`+1.1%\n4 more like these.\n${UNTESTED}\n<i>`);
    expect(digest({ ...day, watchlist_setups: 0 })).toContain(`+1.1%\n${UNTESTED}\n<i>Mon 14 Dec close`);
  });

  it('lists a name without a figure when its day move is not known, and never invents one', () => {
    const text = digest({ ...day, strong_names: [{ symbol: 'ADBE' }, { symbol: 'TXN', day_change_pct: 1.1, day: '2026-12-14' }] });
    expect(text).toContain('\n<b>Adobe</b> (ADBE, design software)\n🔺 <b>Texas Instruments</b>');
  });

  it('a name that last closed on another day says its own day', () => {
    const text = digest({ ...day, strong_names: [{ symbol: 'ADBE', day_change_pct: 3.4, day: '2026-12-14' }, { symbol: 'BHP.AX', day_change_pct: 0.9, day: '2026-12-15' }] });
    expect(text).toContain('+3.4%\n');
    expect(text).toMatch(/\(BHP\.AX[^)]*\) \+0\.9% · Tue 15 Dec\n/);
  });

  it('a day with no strong setup is a quiet day, said in the approved words', () => {
    expect(digest({ strong_setups: 0, watchlist_setups: 0, alerts_sent: 0, session_date: '2026-12-14', session_closed: true, levels_checked: 2, levels_unchecked: 0, level_crossed: false })).toBe(
      ['<b>A quiet day: nothing new for you</b>', '', 'None of your names crossed a level.', '<i>Mon 14 Dec close · Research, not advice.</i>'].join('\n'),
    );
  });

  it('a quiet day never says "not crossed" of a level that was crossed or could not be checked', () => {
    const quiet = { strong_setups: 0, watchlist_setups: 0, alerts_sent: 0, session_date: '2026-12-14', session_closed: true };
    expect(digest({ ...quiet, levels_checked: 2, level_crossed: true })).not.toContain('crossed a level');
    expect(digest({ ...quiet, levels_checked: 0, levels_unchecked: 2 })).toContain('\n\n2 of your levels could not be checked.\n<i>');
    expect(digest({ ...quiet, levels_checked: 0, levels_unchecked: 2 })).not.toContain('None of your names');
    expect(digest(quiet)).toBe('<b>A quiet day: nothing new for you</b>\n\n<i>Mon 14 Dec close · Research, not advice.</i>');
  });

  it('a quiet day still says what is forming, and does not say "nothing new" to a reader who had alerts', () => {
    const text = digest({ strong_setups: 0, watchlist_setups: 3, alerts_sent: 2, session_date: '2026-12-14', session_closed: true, levels_checked: 1, level_crossed: false });
    expect(text.split('\n')).toEqual([
      '<b>A quiet day: no new setups</b>',
      '',
      '3 names are forming.',
      'None of your names crossed a level.',
      'You had 2 alerts in the last day.',
      '<i>Mon 14 Dec close · Research, not advice.</i>',
    ]);
  });

  it('says close only of a day that was read to its last hour', () => {
    for (const figures of [{ ...day, session_closed: false }, { ...day, session_closed: undefined }]) {
      const text = digest(figures);
      expect(text).toContain('<i>Readings of Mon 14 Dec · Research, not advice.</i>');
      expect(text).not.toContain('close');
    }
  });

  it('keeps the older message when the day it covers is not stored', () => {
    expect(digest({ strong_setups: 2, watchlist_setups: 5 })).toContain('2 strong setups and 5 to watch today');
  });
});

describe('the weekly report', () => {
  const weekly = (figures: Record<string, unknown>) =>
    buildTelegramTextForEvent(
      event({
        type: 'weekly_report',
        title: '3 strong setups and 5 to watch this week',
        body: 'Scanner this week: 38 symbols scored, 3 strong setups, 5 watchlist setups, 2 alerts sent.\nPortfolio this week: +5.4% across 4 measured positions.',
        triggerReason: 'Scheduled weekly report for Saturday 12 December',
        relatedEntityType: undefined,
        relatedEntityId: undefined,
        url: '/radar',
        dedupeKey: 'weekly_report:u1:2026-12-12',
        payload: figures,
      }),
    );
  const week = { strong_setups: 3, watchlist_setups: 5, session_date: '2026-12-11', performance_pct: 5.4, positions_measured: 4, positions_skipped: 0, left_out: '' };

  it('reads as the approved message: the return, across how many shares, the setups, the week it covers', () => {
    expect(weekly(week)).toBe(
      [
        '<b>Your week: up 5.4%</b>',
        '',
        '🔺 <b>+5.4%</b> across your 4 shares',
        '3 names looked like they were turning up.',
        UNTESTED,
        '<i>Week to Fri 11 Dec · Research, not advice.</i>',
      ].join('\n'),
    );
  });

  it('says a fall, a flat week, one share and one or no setups in their own words', () => {
    expect(weekly({ ...week, performance_pct: -2.14, positions_measured: 1, strong_setups: 1 }).split('\n').slice(0, 4)).toEqual([
      '<b>Your week: down 2.1%</b>',
      '',
      '🔻 <b>-2.1%</b> on your 1 share',
      '1 name looked like it was turning up.',
    ]);
    expect(weekly({ ...week, performance_pct: 0.04, strong_setups: 0 }).split('\n').slice(0, 4)).toEqual([
      '<b>Your week: flat</b>',
      '',
      '<b>0.0%</b> across your 4 shares',
      'No names looked like they were turning up.',
    ]);
  });

  it('says what the return leaves out', () => {
    const text = weekly({ ...week, positions_skipped: 1, left_out: '2 positions left out - no cost saved' });
    expect(text).toContain(`turning up.\n1 left out with no stored prices.\n2 positions left out - no cost saved.\n${UNTESTED}\n<i>Week to`);
  });

  it('with no return to show, the week is the setups alone', () => {
    const none = { strong_setups: 3, session_date: '2026-12-11' };
    expect(weekly(none)).toBe(`<b>3 names looked like they were turning up this week</b>\n\n${UNTESTED}\n<i>Week to Fri 11 Dec · Research, not advice.</i>`);
    // A week with none says nothing of the list.
    expect(weekly({ ...none, strong_setups: 0 })).not.toContain('reading list');
    expect(weekly({ ...week, strong_setups: 0 })).not.toContain('reading list');
    expect(weekly({ ...none, strong_setups: 0 }).split('\n')[0]).toBe('<b>A quiet week: no names were turning up</b>');
    expect(weekly({ ...none, positions_measured: 0, left_out: '2 positions left out - no cost saved' })).toContain(`\n\nNo return to show, 2 positions left out - no cost saved.\n${UNTESTED}\n<i>`);
  });

  it('keeps the older message when the week it covers is not stored', () => {
    for (const figures of [{ strong_setups: 3 }, { strong_setups: 3, session_date: '2026-13-45' }, { session_date: '2026-12-11' }]) {
      expect(weekly(figures)).toContain('3 strong setups and 5 to watch this week');
    }
  });
});

describe('the company line', () => {
  it('uses the words stored with the event before the ones that ship with the app', () => {
    const text = watched({ current_move_pct: 11.2, ticker_name: 'Micron', ticker_what: 'computer memory' });
    expect(text).toContain('<b>Micron</b> (MU) · computer memory');
  });

  it('shows the ticker alone for a name Lyra has no words for, and never guesses', () => {
    const text = watched({ current_move_pct: 11.2 }, { relatedEntityId: 'QQZZ', dedupeKey: 'watchlist_price_move:QQZZ:up:10' });
    expect(text.split('\n')[1]).toBe('<b>QQZZ</b>');
  });

  it('writes a name with a sign in it so Telegram can read the message', () => {
    const text = watched({ current_move_pct: 11.2, ticker_name: 'Marks & <Spencer>', ticker_what: 'shops & food' });
    expect(text).toContain('<b>Marks &amp; &lt;Spencer&gt;</b> (MU) · shops &amp; food');
  });
});

describe('the way into the app', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('is a button with the words of the message, and only for an https address', () => {
    expect(openKeyboard('Open TXN', 'https://lyra.example/tickers/TXN')).toEqual({ inline_keyboard: [[{ text: 'Open TXN', url: 'https://lyra.example/tickers/TXN' }]] });
    expect(openKeyboard('Open TXN', 'http://localhost:3000/tickers/TXN')).toBeNull();
    expect(openKeyboard('Open TXN', null)).toBeNull();
  });

  it('is written as a line of text above the last line when asked, and left out when the app has no address', () => {
    const shown = event({ payload: { target_price: 170, current_price: 168.4, candle_time: READ } });
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://localhost:3000');
    expect(buildTelegramTextForEvent(shown, { linkPath: '/tickers/TXN?nid=e1&ch=telegram' })).toContain(
      'You set US$170.00.\n<a href="http://localhost:3000/tickers/TXN?nid=e1&amp;ch=telegram">Open TXN</a>\n<i>Research, not advice.</i>',
    );
    expect(buildTelegramTextForEvent(shown)).not.toContain('<a ');
    expect(buildTelegramTextForEvent(shown, { linkPath: '//elsewhere.example/x' })).not.toContain('<a ');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '');
    vi.stubEnv('APP_BASE_URL', '');
    expect(buildTelegramTextForEvent(shown, { linkPath: '/tickers/TXN' })).not.toContain('<a ');
  });
});

describe('sent through the dispatcher', () => {
  type Sent = { text: string; reply_markup?: { inline_keyboard: { text: string; url?: string }[][] } };
  let fetchMock: ReturnType<typeof vi.fn>;
  const sent = (): Sent[] =>
    fetchMock.mock.calls.filter(([target]) => String(target).includes('api.telegram.org')).map(([, init]) => JSON.parse(String((init as RequestInit).body)) as Sent);

  const tables = (): Record<string, Row[]> => ({
    user_alert_preferences: [{ user_id: 'u1', quiet_hours_enabled: false, telegram_enabled: true, min_signal_score: 40, alert_mode: 'live' }],
    notification_channels: [{ id: 'ch-1', user_id: 'u1', channel_type: 'telegram', destination: '4242', is_active: true, is_verified: true }],
    telegram_chat_proofs: [{ chat_id: '4242', user_id: 'u1' }],
    profiles: [],
    push_subscriptions: [],
    notification_events: [],
    notification_deliveries: [],
  });

  const crossed = {
    userId: 'u1',
    type: 'watchlist_price_move' as const,
    title: 'TXN: your level',
    body: 'TXN closed the hour at US$168.40, below the US$170.00 level you set on 2 December.',
    symbol: 'TXN',
    url: '/watchlist',
    relevanceScore: 95,
    payload: { target_price: 170, current_price: 168.4, target_price_set_at: '2026-12-02T03:00:00Z', candle_time: READ },
    dedupeKey: 'reader_level:TXN:below:170.00:2026-12-14',
  };

  beforeEach(() => {
    // Sent on Tuesday evening in Sydney, a day after the reading. On the real clock the card adds the year from January.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T09:30:00Z') });
    vi.stubEnv('TELEGRAM_BOT_TOKEN', 'test-token');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://lyra.example');
    fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('sends the short message with one button that opens the name, and keeps the full sentence on the record', async () => {
    const data = tables();
    const result = await dispatchNotificationEvent(fakeSupabase(data), crossed);
    expect(result.deliveredChannels).toContain('telegram');

    const [message] = sent();
    expect(message!.text.split('\n')[0]).toBe('<b>Fell below your US$170 level</b>');
    expect(message!.text).toContain('<b>Texas Instruments</b> (TXN) · chips');
    expect(message!.text).not.toContain('<a ');
    const rows = message!.reply_markup!.inline_keyboard;
    expect(rows.map((row) => row.length)).toEqual([1]);
    const button = rows[0]![0]!;
    expect(button.text).toBe('Open TXN');
    expect(button.url).toMatch(/^https:\/\/lyra\.example\/tickers\/TXN\?nid=.+&ch=telegram$/);

    // What /account/messages reads back is the whole sentence, not the short message.
    const stored = data.notification_events[0]!;
    expect(String(stored.title)).toContain('TXN: your level');
    expect(stored.body).toBe(crossed.body);
    expect((stored.payload as Row).ticker_name).toBe('Texas Instruments');
  });

  it('sends a review with Why?, Mute a name and Less like this beside the button that opens the portfolio', async () => {
    const data = tables();
    await dispatchNotificationEvent(fakeSupabase(data), {
      userId: 'u1',
      type: 'monthly_review',
      title: 'November 2026 review: portfolio +6.1%',
      body: 'Portfolio return: +6.1% across 4 measured positions.',
      url: '/portfolio',
      relevanceScore: 100,
      performancePct: 6.1,
      payload: { period: '2026-11', period_label: 'November 2026', performance_pct: 6.1, positions_measured: 4, best: { symbol: 'ADBE', pct: 12.4 }, worst: { symbol: 'TXN', pct: -3 } },
      dedupeKey: 'monthly_review:u1:2026-11',
    });
    const [message] = sent();
    expect(message!.text.split('\n')[0]).toBe('<b>November: your shares rose 6.1%</b>');
    const labels = message!.reply_markup!.inline_keyboard.flat().map((button) => button.text);
    expect(labels).toEqual(['Why?', 'Mute a name', 'Less like this', 'See your portfolio']);
    expect(message!.reply_markup!.inline_keyboard.flat().at(-1)!.url).toMatch(/^https:\/\/lyra\.example\/portfolio\?nid=.+&ch=telegram$/);
    // The best and the hardest name are put into words once, when the event is stored.
    expect((data.notification_events[0]!.payload as Row).ticker_words).toEqual({ ADBE: { name: 'Adobe', what: 'design software' }, TXN: { name: 'Texas Instruments', what: 'chips' } });
  });

  it('sends a new strong setup as the short message, with a button to the page that says why it qualified', async () => {
    const data = tables();
    const shown = setup();
    await dispatchNotificationEvent(fakeSupabase(data), {
      userId: 'u1',
      type: 'signal_alert',
      title: shown.title,
      body: shown.body,
      symbol: 'ADBE',
      url: '/tickers/ADBE',
      relevanceScore: 78,
      payload: shown.payload,
      dedupeKey: shown.dedupeKey,
    });
    const [message] = sent();
    expect(message!.text.split('\n')).toEqual([
      '<b>Turning up after a fall</b>',
      '<b>Adobe</b> (ADBE) · design software',
      '',
      '🔺 <b>US$412.30, +3.4% on the day</b>',
      'Setup score 78 out of 100, up 9.',
      ...HOURLY.split('\n'),
      UNTESTED,
      '<i>Reading of Mon 14 Dec · Research, not advice.</i>',
    ]);
    const last = message!.reply_markup!.inline_keyboard.flat().at(-1)!;
    expect(last.text).toBe('What Lyra read');
    expect(last.url).toMatch(/^https:\/\/lyra\.example\/tickers\/ADBE\?/);
    // The longer sentence, with the readings the card leaves to the page, stays on the record.
    expect(data.notification_events[0]!.body).toBe('Score 78/100 (+9), RSI 41, MACD hist -0.12, vol 1.3x, setup open');
  });

  it('sends the daily digest with its named setups put into words and a button to all the setups', async () => {
    const data = tables();
    await dispatchNotificationEvent(fakeSupabase(data), {
      userId: 'u1',
      type: 'daily_digest',
      title: '1 strong setup today',
      body: 'Scanner today: 38 symbols scored.',
      url: '/radar',
      relevanceScore: 100,
      payload: { strong_setups: 1, watchlist_setups: 0, alerts_sent: 0, session_date: '2026-12-14', session_closed: true, strong_names: [{ symbol: 'ADBE', day_change_pct: 3.4, day: '2026-12-14' }] },
      dedupeKey: 'daily_digest:u1:2026-12-15',
    });
    const [message] = sent();
    expect(message!.text.split('\n').slice(0, 3)).toEqual(['<b>1 name looks like it is turning up</b>', '', '🔺 <b>Adobe</b> (ADBE, design software) +3.4%']);
    expect(message!.reply_markup!.inline_keyboard.flat().map((button) => button.text)).toEqual(['Why?', 'Mute a name', 'Less like this', 'See all setups']);
    expect((data.notification_events[0]!.payload as Row).ticker_words).toEqual({ ADBE: { name: 'Adobe', what: 'design software' } });
  });

  it('sends the weekly report with a button to the portfolio when there is a return, and to the setups when there is none', async () => {
    const send = async (payload: Record<string, unknown>, day: string) => {
      const data = tables();
      await dispatchNotificationEvent(fakeSupabase(data), {
        userId: 'u1',
        type: 'weekly_report',
        title: '3 strong setups this week',
        body: 'Scanner this week: 38 symbols scored.',
        url: '/radar',
        relevanceScore: 100,
        payload,
        dedupeKey: `weekly_report:u1:${day}`,
      });
      return sent().at(-1)!;
    };
    const measured = await send({ strong_setups: 3, session_date: '2026-12-11', performance_pct: 5.4, positions_measured: 4 }, '2026-12-12');
    expect(measured.text.split('\n')[0]).toBe('<b>Your week: up 5.4%</b>');
    expect(measured.reply_markup!.inline_keyboard.flat().map((button) => button.text)).toEqual(['Why?', 'Mute a name', 'Less like this', 'See your portfolio']);
    expect(measured.reply_markup!.inline_keyboard.flat().at(-1)!.url).toMatch(/^https:\/\/lyra\.example\/portfolio\?/);
    const setupsOnly = await send({ strong_setups: 3, session_date: '2026-12-18' }, '2026-12-19');
    expect(setupsOnly.reply_markup!.inline_keyboard.flat().at(-1)).toMatchObject({ text: 'See all setups' });
    expect(setupsOnly.reply_markup!.inline_keyboard.flat().at(-1)!.url).toMatch(/^https:\/\/lyra\.example\/radar\?/);
  });

  it('writes the way in as text when the app has no https address for a button', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://localhost:3000');
    await dispatchNotificationEvent(fakeSupabase(tables()), crossed);
    const [message] = sent();
    expect(message!.reply_markup).toBeUndefined();
    expect(message!.text).toMatch(/<a href="http:\/\/localhost:3000\/tickers\/TXN\?nid=[^"]+&amp;ch=telegram">Open TXN<\/a>\n<i>Research, not advice\.<\/i>$/);
  });

  it('draws the same short message when an event held overnight is released', async () => {
    const data = tables();
    data.notification_events.push({
      id: 'evt-held-1',
      type: 'portfolio_price_move',
      severity: 'high',
      user_id: 'u1',
      title: 'TXN portfolio price move down 10',
      body: 'Portfolio holding TXN moved -10.4% from cost basis, crossing -10%.',
      trigger_reason: 'Portfolio holding TXN moved -10.4% from cost basis, crossing -10%.',
      evidence_refs: [],
      symbol: 'TXN',
      related_entity_type: 'symbol',
      related_entity_id: 'TXN',
      relevance_score: 95,
      payload: { current_move_pct: -10.4, threshold_pct: -10, current_price: 168.4, candle_time: READ, ticker_name: 'Texas Instruments', ticker_what: 'chips' },
      dedupe_key: 'portfolio_price_move:TXN:down:10',
      idempotency_key: 'evt-held-1:event',
      url: '/portfolio',
      created_at: new Date().toISOString(),
    });
    data.notification_deliveries.push({ event_id: 'evt-held-1', user_id: 'u1', channel: 'held', status: 'held', idempotency_key: 'evt-held-1:held', created_at: new Date().toISOString() });

    const result = await sweepNotifications(fakeSupabase(data), new Date());
    expect(result.released).toBe(1);
    const [message] = sent();
    expect(message!.text).toBe(
      ['<b>10% under what you paid</b>', '<b>Texas Instruments</b> (TXN) · chips', '', '🔻 <b>-10.4%</b> since you bought', 'Price US$168.40 at the hourly close, Mon 14 Dec.', '<i>Research, not advice.</i>'].join('\n'),
    );
    expect(message!.reply_markup!.inline_keyboard[0]![0]!.text).toBe('Open your holding');
  });
  it('keeps the line that says a retried alert is late, under the figures of the short message', async () => {
    vi.stubEnv('DELIVERY_RECOVERY', 'on');
    // Sent again at 2:00pm Sydney on Tuesday 15 December; the alert was made 20 minutes before.
    const now = new Date('2026-12-15T03:00:00Z');
    const made = new Date(now.getTime() - 20 * 60_000).toISOString();
    const data = tables();
    data.notification_events.push({
      id: 'evt-late-1',
      type: 'watchlist_price_move',
      severity: 'medium',
      user_id: 'u1',
      title: 'TXN: your level',
      body: crossed.body,
      trigger_reason: crossed.body,
      evidence_refs: [],
      symbol: 'TXN',
      related_entity_type: 'symbol',
      related_entity_id: 'TXN',
      relevance_score: 95,
      payload: { ...crossed.payload, ticker_name: 'Texas Instruments', ticker_what: 'chips' },
      dedupe_key: crossed.dedupeKey,
      idempotency_key: 'evt-late-1:event',
      url: '/watchlist',
      created_at: made,
    });
    data.notification_deliveries.push({ event_id: 'evt-late-1', user_id: 'u1', channel: 'telegram', status: 'failed', error_message: '[refused_retry] telegram 429', idempotency_key: 'evt-late-1:telegram:ch-1', created_at: made });

    expect((await sweepNotifications(fakeSupabase(data), now)).retried).toBe(1);
    const [message] = sent();
    expect(message!.text).toBe(
      [
        '<b>Fell below your US$170 level</b>',
        '<b>Texas Instruments</b> (TXN) · chips',
        '',
        '🔻 <b>US$168.40</b> at the hourly close, Mon 14 Dec',
        'You set US$170.00 on 2 Dec.',
        'Delayed: this alert is from 1:40pm Sydney time.',
        '<i>Research, not advice.</i>',
      ].join('\n'),
    );
  });
});
