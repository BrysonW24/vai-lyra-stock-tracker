/**
 * Ask Lyra telling the truth about its own figures, its name rows and its next steps (the walk of
 * 17 Dec on Solo, v0.474.0): a market question answered "placeholder illustration", an answer naming
 * four strong setups over three rows, and a next step that asked the question again in other words.
 */
import { describe, expect, it } from 'vitest';
import { removeSampleClaims, sampleClaimSentences } from '@/lib/ai/scan-basis';
import { alreadyAnswered, asksAgain, nextSteps, NO_INTERESTS, rowsNote } from '@/lib/ai/next-steps';
import { buildGrounding } from '@/lib/ai/chat-context';
import { CHAT_ANSWER } from '@/lib/ai/prompts/chat';
import { demoDashboardData } from '@/lib/demo-data';
import { demoMarketContext } from '@/lib/market-context';
import type { DashboardData } from '@/types/scanner';

const WALK_REPLY =
  "Lyra's figures are as of the last scan, 1 minute ago, with scores worked out on daily bars - not real-time. It’s just a placeholder illustration and doesn’t reflect today’s actual market conditions.";

const NOW = new Date('2026-12-17T14:16:45Z');
const solo = { ...demoDashboardData, mode: 'solo', signals: demoDashboardData.signals.map((s) => ({ ...s, sample: false })), portfolio: [], watchlist: [], latestRun: { ...demoDashboardData.latestRun!, finishedAt: '2026-12-17T14:16:44Z' } } as DashboardData;
const sampleStrip = { ...demoMarketContext, source: 'sample' } as typeof demoMarketContext;
const read = {
  session: '2026-12-16',
  strong: [{ symbol: 'SWKS', score: 95 }, { symbol: 'TSM', score: 80 }],
  covered: ['SWKS', 'TSM'],
  figures: [
    { title: 'The session', lines: ['Prices for 58 of the 62 names Lyra lists.', '21 closed higher, 33 lower, 4 flat.', 'Middle move -0.6%.'] },
    { title: 'Biggest falls', lines: ['CRM down 4.2%'] },
  ],
};
const ground = (closeSetups: typeof read | null) => buildGrounding(solo, NOW, sampleStrip, { screen: '/portfolio', timeZone: 'Australia/Sydney', soloMode: true, closeSetups });

describe('a market question on Solo answers from the read Lyra holds (fix at source)', () => {
  it('puts the read Updates shows into the grounding, with what it covers, and keeps the sample strip out', () => {
    const text = ground(read);
    expect(text).toContain("MARKET READ (Lyra's own read of the US session of Wednesday 16 December 2026");
    expect(text).toContain('it covers those names, not an index or the whole market');
    expect(text).toContain('- The session: Prices for 58 of the 62 names Lyra lists. 21 closed higher, 33 lower, 4 flat. Middle move -0.6%.');
    expect(text).toContain('quote nothing from it');
    expect(text).not.toContain('say the strip is sample data and that live market figures are not available here');
  });

  it('says plainly the market read is not in Solo right now when it could not be read', () => {
    const text = ground(null);
    expect(text).toContain('the market read is not available in Solo right now');
    expect(text).not.toContain('MARKET READ');
  });
});

describe('an answer calling Lyra figures placeholder or made up becomes the plain fallback', () => {
  const context = ground(read);

  it('catches the walk reply and gives the fallback, with the age the model was told', () => {
    expect(sampleClaimSentences(WALK_REPLY, context)).toHaveLength(1);
    expect(removeSampleClaims(WALK_REPLY, context)).toEqual({
      text: "I can only speak to the last scan. Lyra's figures are as of the last scan, under a minute ago, with scores worked out on daily bars - not real-time.",
      removed: 1,
    });
  });

  it.each([
    'The scores here are made up for illustration.',
    'These figures are illustrative only.',
    'The prices shown are sample data.',
    "NVDA's score is a sample, not a reading.",
    "The numbers aren't real.",
    "It's just a placeholder.",
    'These are made-up numbers.',
    "Lyra's figures are fictional.",
    "The data doesn't reflect the actual market.",
  ])('catches: %s', (sentence) => {
    expect(sampleClaimSentences(sentence, context)).toEqual([sentence]);
  });

  it.each([
    'The market strip on screen is sample data, so I have not quoted it.',
    'Panels labelled Sample are seeded examples.',
    'Practice trades are marked as practice.',
    'The demo tour uses sample data.',
    "Lyra's figures are as of the last scan - not real-time.",
    'The track record rests on a small sample of 40 signals.',
    'This is a sample of the names on the scan.',
    'NVDA scores 70 and sits in the reset band.',
    // Ordinary sentences about companies and news use the same words: they are never a claim about Lyra's figures.
    'Chip names made up most of the rises.',
    'Data centre sales made up 88% of revenue.',
    'Smartphones made up a third of Apple sales last year.',
    'Earnings were made up mostly of one-off gains.',
    'Revenue is made up of cloud and licences.',
    'The studio said its new series is fictional.',
    'The company was accused of using fabricated invoices.',
    'The lawsuit alleges fabricated data in the trial results it filed.',
    'The chart is an illustration of how the RSI band works.',
    "The forecast doesn't represent the actual outcome, which is still unknown.",
    'The news story is an illustration of how rates move chip names.',
  ])('leaves a true sentence alone: %s', (sentence) => {
    expect(sampleClaimSentences(sentence, context)).toEqual([]);
  });

  it('lets an all-sample demo dataset be called sample', () => {
    const demo = 'DATA SOURCE: demo data. Every signal and price here is an illustrative SAMPLE, not a live market scan.';
    expect(removeSampleClaims('These are sample figures.', demo).removed).toBe(0);
  });

  it("runs inside Ask Lyra's own check, so the reply never reaches the reader and the eval counts it a miss", () => {
    const input = {
      conversation: [{ role: 'user' as const, content: 'What does the market look like today?' }],
      actionsEnabled: false,
      tone: '',
      limits: '',
      dashboard: context,
      card: '',
      deviceBook: '',
      history: '',
      docs: '',
    };
    const checked = CHAT_ANSWER.check(`${WALK_REPLY}\nFOLLOW_UPS: What does the score mean?`, input, CHAT_ANSWER.render(input));
    expect(checked.status).toBe('ok');
    expect(checked.value?.text).toMatch(/^I can only speak to the last scan\. /);
    expect(checked.flags).toContain('stripped:sample_claim');
  });
});

describe('every name in the text has a row or a reason', () => {
  it('says in plain words which names have no row and where they are', () => {
    const note = (strongOver: string[], otherOver: string[], unscored: string[], shown = 3, restOnRadar = true) => rowsNote({ shown, strongOver, otherOver, unscored, restOnRadar });
    expect(note(['VRT'], [], [])).toBe('Scores are shown for the first 3. VRT is also a strong setup.');
    expect(note(['VRT'], ['AMD', 'MSFT'], ['CRWV'])).toBe('Scores are shown for the first 3. VRT is also a strong setup; the rest are on Radar.');
    expect(note(['VRT', 'ADBE'], [], [])).toBe('Scores are shown for the first 3. VRT and ADBE are also strong setups.');
    expect(note([], ['AMD'], [])).toBe('Scores are shown for the first 3. The rest are on Radar.');
    // Solo's Radar lists only the names it scored today: a name from the read that is not there is never sent to Radar.
    expect(note(['VRT'], ['AMD'], ['CRWV'], 3, false)).toBe('Scores are shown for the first 3. VRT is also a strong setup; the others have no row here.');
    expect(note([], ['AMD'], ['CRWV'], 3, false)).toBe('Scores are shown for the first 3. The others have no row here.');
    // Fewer than three rows and a name with no score: not "the first 3".
    expect(note([], [], ['ZZZ'], 2)).toBe('ZZZ has no score from the scan yet.');
    expect(note([], [], [])).toBeNull();
  });

  it('no next step asks for what the answer just gave', () => {
    const listed = 'Strong setups at the close were ENTG, SWKS, TSM and VRT.';
    const steps = (answered: string) => nextSteps({ ...NO_INTERESTS, asked: ['What does the market look like today?'], answered }).map((step) => step.text);
    expect(steps(listed)).not.toContain('Which names are strong setups right now?');
    expect(steps('Of 62 scanned names, 43 rose, 17 fell and 2 were flat. The middle move was +1.4%.')).not.toContain('What does the market look like today?');
    expect(steps('NVDA scores 70.')).toContain('Which names are strong setups right now?');
    expect(alreadyAnswered({ text: 'Which names are strong setups right now?', from: 'scan' }, listed)).toBe(true);
    expect(alreadyAnswered({ text: 'What does the score mean?', from: 'scan' }, listed)).toBe(false);
  });
});

describe('a next step never asks the question just asked, in other words', () => {
  const steps = (asked: string[]) => nextSteps({ ...NO_INTERESTS, scanned: ['NVDA', 'SWKS'], asked }).map((step) => step.text);

  it('drops "strong setups right now" after "Which names are strongest today?" and takes the next', () => {
    expect(steps(['Which names are strongest today?'])).toEqual(['What does the market look like today?', 'What does the score mean?']);
  });

  it.each([
    ['What does the market look like today?', 'How are markets today?'],
    ['What does the score mean?', 'How is the score worked out?'],
    ['Which names are strong setups right now?', 'What are the top setups?'],
  ])('"%s" is the same question as "%s"', (step, question) => {
    expect(asksAgain({ text: step, from: 'scan' }, question)).toBe(true);
  });

  it('reads a named step against the name asked about', () => {
    expect(asksAgain({ text: 'How does the scan read NVDA?', from: 'question', symbol: 'NVDA' }, "What is NVDA's setup on the scan?")).toBe(true);
    expect(asksAgain({ text: 'What does NVDA do?', from: 'question', symbol: 'NVDA' }, "What is NVDA's setup on the scan?")).toBe(false);
    expect(steps(["What is NVDA's setup on the scan?"])[0]).toBe('What does NVDA do?');
    // How a name is doing today is a different question from how the scan reads it.
    expect(steps(['How is NVDA doing today?'])[0]).toBe('How does the scan read NVDA?');
    expect(asksAgain({ text: 'What does NVDA do?', from: 'question', symbol: 'NVDA' }, 'Tell me about NVDA')).toBe(true);
  });

  it.each([
    ['Which names are strong setups right now?', 'Is NVDA a strong setup?'],
    ['What does the market look like today?', "What is NVDA's market cap?"],
    ['What does the score mean?', 'Why did NVDA score 70?'],
  ])('keeps "%s" after a different question: %s', (step, question) => {
    expect(asksAgain({ text: step, from: 'scan' }, question)).toBe(false);
  });
});
