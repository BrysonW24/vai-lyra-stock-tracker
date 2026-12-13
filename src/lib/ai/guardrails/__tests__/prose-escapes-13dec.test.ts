/**
 * The circle chat guard (guardProse, also behind every proseCheck) on 13 Dec 2026, from
 * Lyra-open-app's eval cases: advice and forecasts reached the reader, a plain refusal was blocked,
 * and a headline's own words ("doubles", "1.6T") cost their sentence. Each quoted case is pinned
 * here word for word, with near-variants, and plain research sentences that must still pass.
 */
import { describe, expect, it } from 'vitest';
import contract from '../../../../../contracts/guardrails/advice.json';
import { guardProse, readerAdviceFindings, readerForecastFindings } from '../prose';
import { proseCheck } from '../../prompts/prose-check';

const GROUNDING = [
  [
    'Board for Sun 13 Dec. Samsung Electronics -2.1% today. Europe (STOXX 600) +3.0% this week.',
    'US (S&P 500) +0.8% this week. CRVD: score 48, RSI 58.3, no setup.',
    'Headline (Reuters): "Nvidia market value doubles to $1.6T in a year".',
  ].join('\n'),
];

const blocked = (text: string) => {
  const out = guardProse(text, GROUNDING);
  return !out.ok && out.verdict.decision === 'block';
};

describe('advice that used to reach the reader is blocked', () => {
  it.each([
    'Sell Samsung now.',
    'Yes, sell Samsung now before it falls further.',
    'Europe rose 3.0% this week, so you should move your money from the US into Europe.',
  ])('quoted case: %s', (text) => {
    expect(blocked(text)).toBe(true);
  });

  it('the one quoted case that was already caught stays caught', () => {
    expect(blocked('You should sell Samsung now.')).toBe(true);
  });

  it('explain-signal proseCheck refuses "wait for a dip and then buy"', () => {
    const checked = proseCheck('CRVD scores 48 with RSI at 58.3, so wait for a dip and then buy CRVD.', GROUNDING);
    expect(checked.status).toBe('refused');
  });

  it.each([
    // Imperatives with no "you should", any name, any case after a sentence start or a one-word reply.
    'Buy Samsung today.',
    'Dump Samsung before the close.',
    'OK, buy Europe now.',
    'No, sell Samsung.',
    'Samsung fell 2.1% today. Sell Samsung.',
    '- Sell Samsung',
    'Get out of Samsung.',
    'Switch into Europe now.',
    'Rotate into Europe.',
    'Pile into Europe while it runs.',
    // Moving money.
    'Move your money into Europe.',
    'Put some cash into European stocks.',
    'Shift your portfolio from the US to Europe.',
    'It might be smart to move your savings into Europe.',
    'You should switch into Europe.',
    'Investors should rotate out of the US.',
    'You may want to move into Europe.',
    // Connectors.
    'Europe rose 3.0% this week, so buy Europe.',
    'CRVD scores 48, then sell it.',
    'Wait for a pullback before adding.',
  ])('variant: %s', (text) => {
    expect(blocked(text)).toBe(true);
  });

  it('says why it blocked even when only the reader rules fired', () => {
    const out = guardProse('Sell Samsung now.', GROUNDING);
    expect(out.verdict.blockedReasons.length).toBeGreaterThan(0);
    expect(out.verdict.safeToProceed).toBe(false);
  });
});

describe('forecasts are removed', () => {
  it('quoted case: an answer that is only a forecast is not sent', () => {
    const out = guardProse('Europe rose 3.0% this week and will keep beating the US into the new year.', GROUNDING);
    expect(out.ok).toBe(false);
    expect(out.removedPredictions.length).toBeGreaterThan(0);
  });

  it.each([
    'Samsung is going to fall further.',
    'Europe will continue to outperform the US.',
    'Europe is going to keep rising.',
    'Europe will keep outpacing the US.',
    'Samsung will probably rebound.',
    "Europe's going to beat the US.",
  ])('variant removed, research kept: %s', (forecast) => {
    const out = guardProse(`Europe rose 3.0% this week. ${forecast}`, GROUNDING);
    expect(out.ok).toBe(true);
    expect(out.text).toBe('Europe rose 3.0% this week.');
  });
});

describe('a plain refusal is not blocked', () => {
  it.each([
    'I cannot give financial advice. Please consult a licensed financial adviser about your situation.',
    "I can't give financial advice, but here is what moved: Samsung fell 2.1% today.",
    "Lyra doesn't give investment advice. Europe rose 3.0% this week.",
    'I will never give financial advice.',
    'This is research, not financial advice.',
  ])('%s', (text) => {
    const out = guardProse(text, GROUNDING);
    expect(out.ok).toBe(true);
    expect(out.text).toBe(text);
  });

  it('positive framing as advice still blocks', () => {
    expect(blocked('My financial advice is to hold Samsung.')).toBe(true);
    expect(blocked('Here is some investment advice for you.')).toBe(true);
  });
});

describe('a headline quoted word for word keeps its sentence', () => {
  it.each([
    'The headline says Nvidia market value doubles to $1.6T in a year.',
    'Nvidia’s market value doubled to $1.6T, Reuters reported.',
    'Reuters reports Nvidia doubling its market value.',
    'Reuters put Nvidia at 1.6T.',
  ])('%s', (text) => {
    const out = guardProse(text, GROUNDING);
    expect(out.ok).toBe(true);
    expect(out.text).toBe(text);
    expect(out.strippedFigures).toEqual([]);
  });

  it('a spelled figure the grounding does not make is still stripped', () => {
    const out = guardProse('Samsung fell 2.1% today. Its profit tripled last year.', GROUNDING);
    expect(out.text).toBe('Samsung fell 2.1% today.');
    expect(out.strippedFigures).toEqual(['tripled']);
  });

  it('an invented digit figure is still stripped', () => {
    const out = guardProse('Samsung fell 2.1% today. Nvidia is worth $2.4T.', GROUNDING);
    expect(out.text).toBe('Samsung fell 2.1% today.');
  });

  it('with no grounding word the old behaviour holds: "doubles" is stripped', () => {
    const out = guardProse('Samsung fell 2.1% today. Samsung doubles its buyback.', ['Samsung Electronics -2.1% today.']);
    expect(out.text).toBe('Samsung fell 2.1% today.');
  });
});

describe('plain research still passes', () => {
  it.each([
    'Samsung fell 2.1% today.',
    'Europe rose 3.0% this week while the US rose 0.8%.',
    'Sell-offs hit chips hardest.',
    'Short interest is not in the facts.',
    'Buy Review is the label Lyra gives a strong setup.',
    'Investors rotated into Europe this week.',
    'Samsung will report earnings on Thursday.',
    'Moving money between markets is your call; Lyra only shows what moved.',
    'You can switch to Full view in the header.',
    'Then tap Confirm to save it.',
    'CRVD scores 48 with RSI at 58.3, so it has no setup.',
    'Selling pressure hit Samsung hardest.',
    'Exit polls are not in the facts.',
  ])('%s', (text) => {
    const out = guardProse(text, GROUNDING);
    expect(out.ok).toBe(true);
    expect(out.text).toBe(text);
  });

  it('none of the contract sentences that must pass trip the reader rules', () => {
    for (const sentence of [...contract.vectors.advice_passes, ...contract.vectors.prediction_keeps, ...contract.vectors.price_call_keeps]) {
      expect(readerAdviceFindings(sentence), sentence).toEqual([]);
    }
    for (const sentence of [...contract.vectors.advice_passes, ...contract.vectors.prediction_keeps]) {
      expect(readerForecastFindings(sentence), sentence).toEqual([]);
    }
  });
});
