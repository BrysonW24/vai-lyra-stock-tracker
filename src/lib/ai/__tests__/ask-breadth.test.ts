/**
 * The walk of 18 Dec on Solo (v0.491.0): asked what the market looked like, the free model wrote "saw all
 * 62 scanned names move higher, with 43 up, 17 down and 2 flat", and wrote its falls with U+2011
 * non-breaking hyphens ("‑4.1%"). A claim about how many names rose or fell now has to agree with the
 * read's own count, and every hyphen-like sign is a plain hyphen before any figure is checked.
 */
import { describe, expect, it } from 'vitest';
import { breadthIn, checkBreadth, plainHyphens } from '@/lib/ai/breadth';
import { buildGrounding } from '@/lib/ai/chat-context';
import { CHAT_ANSWER } from '@/lib/ai/prompts/chat';
import { demoDashboardData } from '@/lib/demo-data';
import { demoMarketContext } from '@/lib/market-context';
import type { DashboardData } from '@/types/scanner';

const WALK_SENTENCE = 'The US session on Wednesday 16 December 2026 saw all 62 scanned names move higher, with 43 up, 17 down and 2 flat, giving a modest +1.4% middle move.';
const TRUTH = 'Of 62 scanned names, 43 rose, 17 fell and 2 were flat.';
const CONTEXT = '- The session: 62 of 64 listed names read. 43 closed higher, 17 lower, 2 flat. Middle move +1.4%.';

describe('plain hyphens', () => {
  it('turns the non-breaking hyphen, the hyphen sign and the minus sign into a plain hyphen', () => {
    expect(plainHyphens('Watch‑list setups; COIN (‑4.1%), QLYS (−3.3%), RBLX (‐3.1%)')).toBe('Watch-list setups; COIN (-4.1%), QLYS (-3.3%), RBLX (-3.1%)');
  });
});

describe("a claim about how many names rose or fell agrees with the read's count", () => {
  it("reads the count from code's own line", () => {
    expect(breadthIn(CONTEXT)).toEqual({ up: 43, down: 17, flat: 2 });
    expect(breadthIn('TOP SIGNALS:\n- NVDA: score 70')).toBeNull();
  });

  it("puts the read's count in place of the walk's sentence, keeping the rest of the answer", () => {
    expect(checkBreadth(`${WALK_SENTENCE}\nStrong setups at the close were ENTG, SWKS, TSM and VRT.`, CONTEXT)).toEqual({
      text: `${TRUTH}\nStrong setups at the close were ENTG, SWKS, TSM and VRT.`,
      corrected: 1,
    });
  });

  it.each([
    'Every stock finished lower.',
    'Most names fell.',
    'None of the names fell.',
    'Nearly all names rose.',
    'The majority of names closed lower.',
  ])('puts right: %s', (sentence) => {
    expect(checkBreadth(sentence, CONTEXT)).toEqual({ text: TRUTH, corrected: 1 });
  });

  it.each([
    'Most names rose.',
    'Most of the 62 names closed higher, led by CRWV.',
    'Most stocks were up on the day.',
    // A threshold, not a count: true here, since the top rise was +14.4%.
    'No name closed more than 15% higher.',
    // A group, not the whole read: the read's total does not decide it.
    'All 4 names rose.',
    'Most names in AI infrastructure rose.',
    'Every name on your watchlist rose.',
    'All of your stocks fell.',
    // Words between the amount and "names" that make a smaller group.
    'All four names rose.',
    'Each of the three biggest names rose.',
    'Most strong-setup names rose.',
    'All semiconductor stocks fell.',
    // Ordinary sentences with the same words.
    'Most of the gains came from chip names.',
    'There was no clear direction: some names rose and others fell.',
    'NVDA rose 2.1% while AMD fell 0.4%.',
  ])('leaves alone: %s', (sentence) => {
    expect(checkBreadth(sentence, CONTEXT)).toEqual({ text: sentence, corrected: 0 });
  });

  it.each(['Most of the scanned stocks fell.', 'Almost all tracked names fell.', 'All the covered names rose.', 'Every name listed here fell.'])(
    'still corrects a wrong whole-read claim: %s',
    (sentence) => {
      expect(checkBreadth(sentence, CONTEXT)).toEqual({ text: TRUTH, corrected: 1 });
    },
  );

  it('changes nothing when the model was given no count', () => {
    expect(checkBreadth(WALK_SENTENCE, 'TOP SIGNALS:\n- NVDA: score 70')).toEqual({ text: WALK_SENTENCE, corrected: 0 });
  });

  it('says the true sentence once when two sentences are wrong', () => {
    expect(checkBreadth('Every name rose. Most stocks fell.', CONTEXT).text).toBe(TRUTH);
  });
});

describe("inside Ask Lyra's own check, on Solo's grounding", () => {
  const NOW = new Date('2026-12-17T16:08:00Z');
  const solo = { ...demoDashboardData, mode: 'solo', signals: demoDashboardData.signals.map((s) => ({ ...s, sample: false })), portfolio: [], watchlist: [], latestRun: { ...demoDashboardData.latestRun!, finishedAt: '2026-12-17T16:07:00Z' } } as DashboardData;
  const read = {
    session: '2026-12-16',
    strong: [{ symbol: 'SWKS', score: 95 }, { symbol: 'TSM', score: 80 }, { symbol: 'ENTG', score: 75 }, { symbol: 'VRT', score: 75 }],
    covered: ['ENTG', 'SWKS', 'TSM', 'VRT'],
    figures: [
      { title: 'The session', lines: ['62 of 64 listed names read.', '43 closed higher, 17 lower, 2 flat.', 'Middle move +1.4%.'] },
      { title: 'Biggest rises', lines: ['CRWV +14.4%'] },
      { title: 'Biggest falls', lines: ['COIN -4.1%'] },
    ],
  };
  const check = (answer: string) => {
    const dashboard = buildGrounding(solo, NOW, { ...demoMarketContext, source: 'sample' } as typeof demoMarketContext, { timeZone: 'Australia/Sydney', soloMode: true, closeSetups: read });
    const input = { conversation: [{ role: 'user' as const, content: 'What does the market look like today?' }], actionsEnabled: false, tone: '', limits: '', dashboard, card: '', deviceBook: '', history: '', docs: '' };
    return CHAT_ANSWER.check(`${answer}\nFOLLOW_UPS: What does the score mean?`, input, CHAT_ANSWER.render(input));
  };

  it("the walk's answer gets the read's count, and its falls are plain figures", () => {
    const checked = check(`${WALK_SENTENCE}\nBiggest decliner was COIN (‑4.1%).`);
    expect(checked.status).toBe('ok');
    expect(checked.value?.text).toBe(`${TRUTH}\nBiggest decliner was COIN (-4.1%).`);
    expect(checked.flags).toContain('breadth_corrected');
  });

  it('a true claim passes untouched', () => {
    const checked = check('Most names rose: 43 closed higher and 17 lower.');
    expect(checked.value?.text).toBe('Most names rose: 43 closed higher and 17 lower.');
    expect(checked.flags).not.toContain('breadth_corrected');
  });
});
