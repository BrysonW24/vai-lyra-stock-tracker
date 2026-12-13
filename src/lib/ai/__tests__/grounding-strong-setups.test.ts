/** Chat and Updates list the same strong setups (row 560): a strong name that is not "prime" is still named. */
import { describe, expect, it } from 'vitest';
import { buildGrounding } from '../chat-context';
import { demoDashboardData } from '@/lib/demo-data';
import { strongSetups } from '@/lib/strong-setups';
import type { SignalRow } from '@/types/scanner';
import { CHAT_ANSWER, type ChatInput } from '../prompts/chat';

const NOW = new Date('2026-12-11T00:30:00Z');
const row = (symbol: string, status: SignalRow['status'], score: number): SignalRow => ({ ...demoDashboardData.signals[0]!, symbol, status, score, rsi: 60, rsiDelta: -1, histDelta: -1, scoreDelta: 0 });

describe('the chat names every strong setup', () => {
  it('lists two strong setups even when only one is prime', () => {
    const signals = [row('MSFT', 'strong_setup', 80), row('SWKS', 'strong_setup', 58), row('AAPL', 'neutral' as SignalRow['status'], 40)];
    const text = buildGrounding({ ...demoDashboardData, signals, portfolio: [], watchlist: [] }, NOW);
    expect(text).toContain('STRONG SETUPS (2');
    expect(text).toMatch(/MSFT score 80, SWKS score 58/);
    expect(text).not.toMatch(/STRONG SETUPS[^\n]*AAPL/);
  });

  it('says none rather than staying silent when there are none, and the helper is the status alone', () => {
    const text = buildGrounding({ ...demoDashboardData, signals: [row('AAPL', 'neutral' as SignalRow['status'], 40)], portfolio: [], watchlist: [] }, NOW);
    expect(text).toContain('STRONG SETUPS: none on the scan right now.');
    expect(strongSetups([{ s: 'strong_setup' }, { s: 'watchlist_setup' }, { s: null }], (r) => r.s)).toEqual([{ s: 'strong_setup' }]);
  });

  it('repairs an exclusive provider claim against the exact MSFT/SWKS scan', () => {
    const signals = [row('MSFT', 'strong_setup', 80), row('SWKS', 'strong_setup', 58), row('AAPL', 'neutral' as SignalRow['status'], 40)];
    const dashboard = buildGrounding({ ...demoDashboardData, signals, portfolio: [], watchlist: [] }, NOW);
    const input: ChatInput = {
      conversation: [{ role: 'user', content: 'Which names are strong setups on the scan?' }],
      actionsEnabled: false, tone: '', limits: '', dashboard, card: '', deviceBook: '', history: '', docs: '',
    };
    const rendered = CHAT_ANSWER.render(input);
    const wrong = CHAT_ANSWER.check('Only MSFT is a strong setup on the scan.', input, rendered);
    expect(wrong.status).toBe('ok');
    expect(wrong.value?.text).toBe('The scan has 2 strong setups: MSFT, SWKS.');
    expect(wrong.flags).toContain('strong_setup_count');
    expect(CHAT_ANSWER.check('Only MSFT.', input, rendered).value?.text).toBe('The scan has 2 strong setups: MSFT, SWKS.');
    const count = CHAT_ANSWER.check('There is one strong setup on the scan: MSFT.', input, rendered);
    expect(count.value?.text).toBe('The scan has 2 strong setups: MSFT, SWKS.');
    const correct = CHAT_ANSWER.check('MSFT and SWKS are strong setups on the scan.', input, rendered);
    expect(correct.value?.text).toBe('MSFT and SWKS are strong setups on the scan.');
    const personal = CHAT_ANSWER.check('Only MSFT is a strong setup in your portfolio.', input, rendered);
    expect(personal.value?.text).toBe('Only MSFT is a strong setup in your portfolio.');
    const prime = CHAT_ANSWER.check('Only MSFT is a prime strong setup.', input, rendered);
    expect(prime.value?.text).toBe('Only MSFT is a prime strong setup.');
  });
});

describe('on Solo, the chat answers from the close Updates shows (row 560, 13 Dec walk)', () => {
  // Solo's chat signals are the few sample names repriced live: SWKS is not among them. Solo's Updates
  // counts every listed name at the last close and listed ADBE and SWKS.
  const sample = [row('ADBE', 'strong_setup', 72), row('MSFT', 'watchlist_setup' as SignalRow['status'], 61)];
  const closeSetups = { session: '2026-12-11', strong: [{ symbol: 'ADBE', score: 72 }, { symbol: 'SWKS', score: 66 }], covered: ['ADBE', 'MSFT', 'SWKS', 'TER'] };
  const solo = { ...demoDashboardData, signals: sample, portfolio: [], watchlist: [] };

  it('lists the close setups with the session they come from, and the names Updates covers as on the scan', () => {
    const text = buildGrounding(solo, NOW, undefined, { soloMode: true, closeSetups });
    expect(text).toContain('STRONG SETUPS (2, every name the engine called a strong setup at the close of the US session of Friday 11 December 2026 - the same list Updates shows): ADBE score 72, SWKS score 66');
    expect(text).toMatch(/SCANNED SYMBOLS \(4\): ADBE, MSFT, SWKS, TER\./);
    // Without the close (an account site, or a Solo read that is not ready), the list is the live signals, as before.
    expect(buildGrounding(solo, NOW, undefined, { soloMode: true })).toContain('STRONG SETUPS (1, every name the engine calls a strong setup - the same count Updates shows): ADBE score 72');
  });

  it('repairs "ADBE is the only one" to the two names Updates lists', () => {
    const dashboard = buildGrounding(solo, NOW, undefined, { soloMode: true, closeSetups });
    const input: ChatInput = {
      conversation: [{ role: 'user', content: 'Which strong setups are there today?' }],
      actionsEnabled: false, tone: '', limits: '', dashboard, card: '', deviceBook: '', history: '', docs: '',
    };
    const reply = CHAT_ANSWER.check('ADBE is the only strong setup today.', input, CHAT_ANSWER.render(input));
    expect(reply.value?.text).toBe('The scan has 2 strong setups: ADBE, SWKS.');
  });

  it('says none at that close when Updates has none, in the words the guard reads', () => {
    const text = buildGrounding(solo, NOW, undefined, { soloMode: true, closeSetups: { ...closeSetups, strong: [] } });
    expect(text).toContain('STRONG SETUPS: none on the scan right now. (None at the close of the US session of Friday 11 December 2026, the same as Updates.)');
  });
});

