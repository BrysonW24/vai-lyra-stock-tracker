/**
 * Ask Lyra telling the truth about its own figures, its name rows and its next steps (the walk of
 * 17 Dec on Solo, v0.474.0): a market question answered "placeholder illustration", an answer naming
 * four strong setups over three rows, and a next step that asked the question again in other words.
 */
import { describe, expect, it } from 'vitest';
import { removeSampleClaims, sampleClaimSentences } from '@/lib/ai/scan-basis';
import { alreadyAnswered, asksAgain, nextSteps, NO_INTERESTS, rowsNote, withoutListedNames, type NameWithoutRow } from '@/lib/ai/next-steps';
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
    const over = (symbol: string, score: number, onRadar = true) => ({ symbol, score, onRadar });
    const other = (symbol: string, onRadar = true): NameWithoutRow => ({ symbol, onRadar });
    const note = (past: ReturnType<typeof over>[], unscored: NameWithoutRow[] = [], said: string[] = []) => rowsNote({ over: past, unscored, said: new Set(said) });
    // Asked for five: three rows, then the two whose list went, with their scores (Lyra-check-a, 21 Dec).
    expect(note([over('NVDA', 41), over('MU', 35)])).toEqual(['Then NVDA 41 and MU 35.']);
    expect(note([over('ENTG', 75, false), over('VRT', 75, false), over('ADBE', 72)])).toEqual(['Then ENTG 75, VRT 75 and ADBE 72.']);
    // The words on screen still name them: one line, and no name given again.
    expect(note([over('VRT', 75), over('AMD', 62)], [other('CRWV')], ['VRT', 'AMD', 'CRWV'])).toEqual(['The rest are on Radar.']);
    // Solo's Radar lists only the names it scored today: a name from the read that is not there is never sent to Radar.
    expect(note([over('VRT', 75, false)], [], ['VRT'])).toEqual(['The others have no row here.']);
    expect(note([over('VRT', 75), over('AMD', 62)], [other('CRWV', false)], ['AMD', 'CRWV'])).toEqual(['Then VRT 75.', 'The others have no row here.']);
    expect(note([], [other('ZZZ')], ['ZZZ'])).toEqual(['ZZZ has no score from the scan yet.']);
    expect(note([])).toEqual([]);
  });

  describe('a list that only repeats the rows under it (walk 21 Dec: the names were given three times)', () => {
    const names = new Map([
      ['SWKS', { company: 'Skyworks Solutions, Inc. Semiconductors', score: 95 }],
      ['TSM', { company: 'Taiwan Semiconductor Semiconductors', score: 79.6 }],
      ['AMD', { company: 'Advanced Micro Devices', score: 62 }],
    ]);
    const drawn = (text: string) => withoutListedNames(text, names);

    it('goes, and its sentence runs on to the rows', () => {
      expect(drawn('The strongest setups today are:\n- SWKS with a score of 95\n- TSM with a score of 80')).toBe('The strongest setups today are:');
      expect(drawn('Two names lead.\n\n1. **Skyworks Solutions (SWKS)** - score 95\n\n2. **TSM**: 80/100, strong setup')).toBe('Two names lead.');
    });

    it('goes when it gives the names alone', () => {
      expect(drawn('Strong setups today:\n- SWKS\n- Taiwan Semiconductor (TSM)')).toBe('Strong setups today:');
    });

    it('leaves a whole sentence where words follow it', () => {
      expect(drawn('The strongest are:\n- SWKS 95\n- TSM 80\n\nBoth reset together.')).toBe('The strongest are below.\n\nBoth reset together.');
      expect(drawn('Top of the scan:\n- SWKS 95\n\nIt reset last week.')).toBe('Top of the scan.\n\nIt reset last week.');
    });

    it.each([
      ['a line says why', 'The strongest are:\n- SWKS 95, RSI turning up\n- TSM 80'],
      ['a line gives a change', 'The strongest are:\n- SWKS 95 (+12)\n- TSM 80'],
      ['a line gives a price', 'The strongest are:\n- SWKS $95\n- TSM $80'],
      ['a line names a stock with no row', 'The strongest are:\n- SWKS 95\n- ZZZ 80'],
      ['two lists sort the names', 'Strong setups:\n- SWKS 95\n\nForming:\n- AMD 62'],
      ['nothing leads into it', '- SWKS 95\n- TSM 80'],
      ['its sentence cannot stand without it', 'Strong setups include:\n- SWKS 95\n\nIt reset last week.'],
      ['there is none', 'SWKS scores 95 and TSM 80.'],
      // A figure that is not the name's score: the rows under it would put the score in its place.
      ['its figures are days', 'Days until each reports:\n- SWKS 12\n- TSM 30'],
      ['its figures are RSI readings', 'RSI readings are:\n- SWKS 41\n- TSM 47'],
      ['its figures are older scores', 'Their scores a month ago:\n- SWKS 71\n- TSM 64'],
      ['only one figure is not a score', 'Days until each reports:\n- SWKS 95\n- TSM 30'],
      ['two names have each other\u2019s score', 'The strongest are:\n- SWKS 80 and TSM 95'],
      ['one figure stands for two names', 'The strongest are:\n- SWKS and TSM 95'],
    ])('stays when %s', (_, text) => {
      expect(drawn(text)).toBe(text);
    });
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
