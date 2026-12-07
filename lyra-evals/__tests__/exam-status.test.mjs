import { describe, expect, it } from 'vitest';
import { examStatus, sittingFrom } from '../exam-status.mjs';

const mark = (id, failures = []) => ({ id, failures });

describe('who has sat the messaging exam', () => {
  it('says why a writer has no score', () => {
    const sat = { writer: 'groq:a', date: '2026-12-01', passed: 3, answers: 6, cases: 2, repeats: 3 };
    const rows = examStatus(['groq:a', 'groq:b', 'cloudflare:c'], [sat], 5, { GROQ_API_KEY: 'x' });
    expect(rows.map((row) => row.why)).toEqual([
      "last sat on 2026-12-01, on 2 of today's 5 cases; not run",
      'never sat it; not run',
      'never sat it; no CLOUDFLARE_AI_TOKEN or CLOUDFLARE_ACCOUNT_ID in this shell',
    ]);
    expect(rows.map((row) => row.canRun)).toEqual([true, true, false]);
    expect(examStatus(['groq:a'], [sat], 2, {})[0]).toMatchObject({ why: null, canRun: false });
  });

  it('records a score only where something answered', () => {
    expect(sittingFrom({ model: 'm', messagingExam: [mark('a'), mark('b', ['figure'])] }, undefined, '2026-12-07')).toEqual(
      { writer: 'm', date: '2026-12-07', passed: 1, answers: 2, cases: 2, repeats: 1 },
    );
    expect(sittingFrom({ model: 'm', messagingExam: [mark('a', ['no_answer'])] }, 'w', '2026-12-07')).toBeNull();
    expect(sittingFrom({ model: 'm' }, 'w', '2026-12-07')).toBeNull();
  });
});
