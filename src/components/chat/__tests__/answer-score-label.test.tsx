// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AnswerScoreLabel } from '../AnswerScoreLabel';
import { FIGURES_ONLY_LEADS } from '@/lib/ai/figures-answer';

type Answer = Parameters<typeof AnswerScoreLabel>[0]['answer'];
const lines = (answer: Answer) => render(<AnswerScoreLabel answer={answer} />).container.querySelectorAll('[data-score-label]').length;

beforeEach(() => vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true, mark: 'too_early' }))));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('is once under an answer that says a score or names a strong setup', () => {
  const says: Answer[] = [
    { content: 'The two highest:', rows: [{ score: 81 }, { score: 72 }] },
    { content: 'Its last month:', chart: { scores: [62, 80] } },
    { content: 'On record:', facts: { pulse: 'Pulse: AAA scans as a strong setup, with 2 facts on record' } },
    { content: 'I can add AAA to your watchlist.', action: { score: 72 }, actionStatus: 'proposed' },
    // The reply no model wrote.
    { content: `${FIGURES_ONLY_LEADS.used_up}\n- AAA: score 81 (+3), watchlist setup, +1.2% on the day, RSI 58` },
    { content: '- On the scan now: 61 names - 3 strong setups, 12 watchlist setups.' },
    { content: 'AAA has a score of 95.' },
    { content: 'AAA is at 72/100 today.' },
    { content: 'Its score has climbed to 72.' },
    { content: 'AAA is 81 out of 100.' },
    { content: 'The score for AAA today is 77.' },
    { content: 'It scans as strong at 91.' },
    { content: 'AAA has a strong set-up.' },
    { content: 'The score for BHP.AX today is 64.' },
    { content: 'The score for BRK-B is 58.' },
    { content: 'AAA: score 72.5' },
    { content: 'AAA has a 72 score.' },
  ];
  for (const answer of says) expect(lines(answer), answer.content).toBe(1);
});

it('is absent under an answer with no score in it', () => {
  const none: Answer[] = [
    { content: 'RSI compares recent rises with recent falls over 14 days.' },
    { content: 'AAA: no score yet, +1.2% on the day.' },
    { content: 'No score yet, RSI 58' },
    { content: 'No score. RSI 58.' },
    { content: 'The score uses 60 days of prices.' },
    { content: 'Lyra scores 100 names every half hour.' },
    { content: 'The score looks at 5 things.' },
    { content: 'The score rose 1.2% this week.' },
    { content: 'The score fell 12.5 points.' },
    { content: 'No score for BHP.AX. RSI 58.' },
    { content: 'I can add ZZZZ to your watchlist.', action: { score: null }, actionStatus: 'proposed' },
    { content: 'Nothing was changed.', action: { score: 72 }, actionStatus: 'dismissed' },
    { content: 'Results are due on 27 Jan.', rows: [] },
  ];
  for (const answer of none) expect(lines(answer), answer.content).toBe(0);
});
