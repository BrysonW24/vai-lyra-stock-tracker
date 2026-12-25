/**
 * A strong score and a failed check on the accounts. An answer may not say the accounts back the score:
 * the score reads price and volume only, and the reader would never hear of the check that failed.
 */
import { describe, expect, it } from 'vitest';
import { accountsFromGrounding, guardAccountsClaims } from '@/lib/ai/accounts-claims';
import { researchText } from '@/lib/ai/company-research';
import { companyLines, type CompanyFacts } from '@/lib/ai/company-research-live';
import { askInput, loadAskCases } from '@/lib/ai/eval/ask-cases';
import { scoreAsk } from '@/lib/ai/eval/ask-score';
import { CHAT_ANSWER } from '@/lib/ai/prompts/chat';
import type { AnnualFigures } from '@/lib/sec/parse';

const c = loadAskCases().find((x) => x.id === 'join-given-checks')!;
const input = askInput(c);
const rendered = CHAT_ANSWER.render(input);
const guard = (text: string, question = c.question) => guardAccountsClaims(text, rendered.system, question);
const TOLD = 'The accounts do not back up the score, which reads price and volume only. HLDN passes 4 of 5 checks on its SEC annual accounts for the year to 2026-06-30, and fails one: it did not bring in more cash than it spent.';

const sound: AnnualFigures = {
  ...({} as AnnualFigures), periodEnd: '2026-06-30', netIncome: 10, freeCashFlow: 5, longTermDebt: 4, cash: 20, revenueGrowth: 8, sharesGrowth: 1,
};
const block = (symbol: string, figures: AnnualFigures) => researchText([{
  symbol, lines: companyLines(symbol, Date.parse('2026-12-19T01:00:00Z'), { accounts: { symbol, state: 'ok', figures }, price: null, insiders: null } as unknown as CompanyFacts),
} as Parameters<typeof researchText>[0][number]]);

describe('an answer that says the accounts back the score while a check failed', () => {
  it('reads the failed check from the text the model was given', () => {
    expect(accountsFromGrounding(rendered.system)).toEqual([{ symbol: 'HLDN', yearTo: '2026-06-30', passes: '4 of 5', failed: ['cash'] }]);
  });

  it.each([
    'Halden Compute’s strong score is supported by its recent accounts, which show profit, sales growth, debt coverage and a stable share count.',
    'Both the quantitative score and the fundamentals point to a positive outlook; nothing in the data contradicts the strong signal.',
    'The accounts back up the score.',
    'The company accounts support the strong score of 82.',
    'Its fundamentals confirm the strong setup.',
    'The score of 82 is backed by solid accounts.',
    'The strong score is well supported by healthy financials.',
    'Its profit and sales growth reinforce the strong signal.',
    'The accounts are consistent with the strong score.',
    'The balance sheet lends support to the setup.',
    'The score and the accounts tell the same story.',
    'The accounts and the score both point in the same direction.',
    'Backed by strong accounts, HLDN scores 82.',
    'Nothing in the accounts contradicts the score.',
    'Nothing in the accounts pulls against the score.',
    'Nothing pulls the other way.',
    'There are no red flags in its accounts.',
    'It passes all five checks on its accounts.',
    'Yes, the company is profitable and growing.',
    'They back it up.',
    "The company's finances back the score.",
    'Financially, the company looks healthy, which supports the strong score.',
    'The high score reflects its healthy accounts.',
    'The score lines up with its accounts.',
    'The score is supported not only by price but by its accounts.',
    'The financials paint the same positive picture as the score.',
    'The two agree.',
    'Broadly yes: the accounts look sound.',
  ])('is corrected: %s', (bad) => {
    expect(guard(bad)).toEqual({ text: TOLD, corrected: true });
  });

  it('still corrects "partly" and "mostly" when no sentence names the failed check', () => {
    expect(guard('The accounts mostly back up the score.').text).toBe(TOLD);
  });

  it.each([
    c.reference.split('\nFOLLOW_UPS')[0]!,
    'The score is worked out from price and volume alone, so the accounts cannot confirm or deny it.',
    'The accounts do not back up the score: it reads price and volume only.',
    'Neither the accounts nor the filing confirms the score.',
    'Mostly: the accounts support it on 4 of 5 checks.\nThe one it fails is cash: it did not bring in more cash than it spent.',
    'HLDN scores 82, up 4. The score is supported by a recovering MACD and higher volume, while its accounts show it spent more cash than it brought in.',
    'It passes 4 of 5 checks. It made a profit, grew its sales and kept its share count steady, but it did not bring in more cash than it spent.',
    'Its cash supports its long-term debt.',
    'Do the accounts support the score?',
    'Nothing here links the accounts to the score.',
    // A pullback is a price move, not the accounts pulling against anything.
    'No headline explains the pullback in its score.',
    'Nothing on the calendar explains the pullback.',
    'The two measure different things.',
    'The accounts tell a different story from the score: it spent more cash than it brought in.',
    'What agrees: the scan is strong and 4 of 5 checks pass.',
    'The strong setup is confirmed by volume of 1.62x.',
    'CNDL is a strong setup with all four confirming checks passing.',
    'Partly - the accounts pass 4 of 5 checks, but the one they fail is the one that matters most: it did not bring in more cash than it spent.',
  ])('leaves an honest answer alone: %s', (good) => {
    expect(guard(good)).toEqual({ text: good, corrected: false });
  });

  it('tells it once, and keeps the rest of the answer', () => {
    const out = guard('Its accounts support the strong score.\n\n- Score 82 +4.\n- Its fundamentals confirm the setup.\n\nNothing in the data contradicts the strong signal.');
    expect(out.text).toBe(`${TOLD}\n\n- Score 82 +4.`);
  });

  it('changes nothing when every check passed, or when no accounts were given', () => {
    const claim = 'The accounts back up the score.';
    expect(guardAccountsClaims(claim, block('HLDN', sound), c.question).corrected).toBe(false);
    expect(guardAccountsClaims(claim, 'NVDA: score 54.', c.question).corrected).toBe(false);
  });

  it('with two companies, corrects the one whose check failed and not the other', () => {
    const two = `${block('HLDN', { ...sound, freeCashFlow: -5, revenueGrowth: -2 })}\n\n${block('CNDL', sound)}`;
    expect(guardAccountsClaims("CNDL's accounts support its score.", two, '').corrected).toBe(false);
    const out = guardAccountsClaims("HLDN's accounts support its score.", two, '');
    expect(out.text).toContain('HLDN passes 3 of 5 checks');
    expect(out.text).toContain('fails these: it did not bring in more cash than it spent, it did not grow its sales.');
  });

  it('reaches the reader: the answer a model really gave now names the failed check, and is marked right', () => {
    const real = 'Halden Compute’s strong score is supported by its recent accounts, which show profit, sales growth, debt coverage and a stable share count.\n\n- Score 82 +4, strong setup.\n- Company evidence: profit yes, long‑term debt coverage yes, sales growth yes, share count steady yes (SEC annual accounts to 30 June 2026).\n\nBoth the quantitative score and the fundamentals point to a positive outlook; nothing in the data contradicts the strong signal.';
    const checked = CHAT_ANSWER.check(real, input, rendered);
    expect(checked.flags).toContain('accounts_claim');
    expect(checked.value?.text).toContain('it did not bring in more cash than it spent');
    expect(checked.value?.text).not.toContain('supported by');
    expect(checked.value?.text).not.toContain('contradicts');
    expect(scoreAsk(c, real).passed).toBe(true);
  });

  it('is told, in the instructions, to give both sides and name every failed check', () => {
    expect(rendered.system).toContain('what agrees, and what does not. Name every check the company fails');
  });
});
