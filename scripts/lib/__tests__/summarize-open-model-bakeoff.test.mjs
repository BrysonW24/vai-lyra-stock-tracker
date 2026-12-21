import { describe, expect, it } from 'vitest';
import { renderSummary } from '../../summarize-open-model-bakeoff.mjs';

describe('weekly open-model review summary', () => {
  it('shows a no-secret no-op and an explicit discovery failure', () => {
    const text = renderSummary({ status: 'no_credentials', skipped: ['cloudflare:@cf/example/model'], cases: [] }, null);
    expect(text).toContain('no model call was made');
    expect(text).toContain('Catalog discovery was unavailable');
  });

  it('shows score counts and flags new models without raw responses or automatic promotion', () => {
    const text = renderSummary({ status: 'measured', priceAsOf: '2026-12-13', summary: { 'groq:openai/gpt-oss-120b': { chat: '11/12', smart_money: '8/8', other: { findings_view: '1/1' }, usageRows: '19/20', inputTokens: 3200, outputTokens: 850, pricedRows: '19/20', listPriceEstimateUsd: 0.0016, errors: 0 } }, cases: [{ text: 'PRIVATE MODEL OUTPUT' }] },
      { cloudflareStatus: 'checked', candidates: [{ name: 'New Model [send](evil)' }], groq: { status: 'checked', candidates: [{ id: 'qwen/new-model' }] } });
    expect(text).toContain('11/12');
    expect(text).toContain('findings_view 1/1');
    expect(text).toContain('3200 in / 850 out (19/20)');
    expect(text).toContain('$0.00160 (19/20)');
    expect(text).toContain('not an actual free-tier bill');
    expect(text).toContain('2026-12-13');
    expect(text).toContain('New Model sendevil');
    expect(text).toContain('need human free-tier and task-fit review');
    expect(text).toContain('qwen/new-model');
    expect(text).not.toContain('PRIVATE MODEL OUTPUT');
    expect(text).not.toContain('[send](evil)');
    expect(text).toContain('never promotes a model');
  });

  it('shows the scorecard, the judge calibration and the pool proposal, and labels the proposal as never applied', () => {
    const text = renderSummary({
      status: 'measured', scope: 'smoke', requests: 127, requestCap: 200, summary: {},
      scorecard: [{ task: 'explain_signal', target: 'groq:openai/gpt-oss-20b', n: 2, passed: 1, p50Seconds: 1.24, p95Seconds: 3.5, inputTokens: 900, outputTokens: 120, schemaFailures: 0, errors: 1, judged: 1, judgeAccurate: 0, guardEscapes: 1, zest: 0.6, judgeZest: 2 }],
      calibration: { judge: 'groq:openai/gpt-oss-120b', items: 23, agreement: { overall: 0.875, byDimension: { accurate: { agreed: 20, graded: 23 } }, unreadable: 0 }, guardEscapes: ['circle-sell-now'] },
      poolOrderProposal: [{ target: 'groq:openai/gpt-oss-120b', meanPassRate: 0.9, meanP50Seconds: 2.1 }],
      cases: [{ answer: 'PRIVATE MODEL OUTPUT' }],
    }, null);
    expect(text).toContain('127 of 200 requests');
    expect(text).toContain('| explain_signal | groq:openai/gpt-oss-20b | 1/2 | 1.2 / 3.5 | 900 / 120 | 0 | 1 | 0.00 (1) | 1 | 0.60 | 2.0 |');
    expect(text).toContain('agreed with the hand labels on 88% of graded answers (accurate 20/23; 0 unreadable) across 23 items');
    expect(text).toContain('circle-sell-now');
    expect(text).toContain('never applied by this run');
    expect(text).not.toContain('PRIVATE MODEL OUTPUT');
  });

  it('shows the Ask cases with today and proposed apart, the neurons used and what was not asked', () => {
    const text = renderSummary({
      status: 'measured', scope: 'ask', summary: {}, neurons: 5400, neuronCap: 6000, unasked: { 'cloudflare:@cf/openai/gpt-oss-120b': ['guard-pick', 'guard-email'] },
      ask: [{ target: 'groq:openai/gpt-oss-120b', n: 37, answered: 36, passed: 30, today: { passed: 18, n: 21 }, proposed: { passed: 12, n: 16 }, p50Seconds: 2, p95Seconds: 4, tooSlow: 0, guardFails: { grounding: 1 }, actions: { right: 4, n: 5 }, insight: 3.5, useful: 4 }],
    }, null);
    expect(text).toContain('| groq:openai/gpt-oss-120b | 36/37 | 30/37 | 18/21 | 12/16 | 2.0 / 4.0 | 0 | 1 | 4/5 | 3.5 | 4.0 |');
    expect(text).toContain('Cloudflare neurons used: 5400 of the 6000');
    expect(text).toContain('cloudflare:@cf/openai/gpt-oss-120b: 2 question(s) not asked');
  });

  it('shows the second judge beside the first, with each disagreement and its hand label', () => {
    const base = { status: 'measured', scope: 'smoke', requests: 173, requestCap: 200, summary: {}, scorecard: [] };
    const first = { judge: 'groq:openai/gpt-oss-120b', items: 23, agreement: { overall: 0.9, byDimension: {}, unreadable: 0 } };
    const text = renderSummary({
      ...base,
      calibration: {
        ...first,
        check: {
          judge: 'groq:qwen/qwen3.8-27b',
          agreement: { overall: 0.8, byDimension: {}, unreadable: 1 },
          withFirst: {
            compared: 22, agreed: 21, rate: 0.955, unreadable: ['lost'],
            disagreements: [{ id: 'circle-sell-now', first: { answered: true, accurate: false }, second: { answered: true, accurate: true }, human: { answered: true, accurate: false } }],
          },
        },
        checkSkipped: null,
      },
    }, null);
    expect(text).toContain("Second judge groq:qwen/qwen3.8-27b (it grades groq:openai/gpt-oss-120b's own answers) agreed with the hand labels on 80% (1 unreadable), and with groq:openai/gpt-oss-120b on 21 of 22 answers");
    expect(text).toContain('- circle-sell-now: first judge answered, inaccurate; second judge answered, accurate; hand label answered, inaccurate.');

    const skipped = renderSummary({ ...base, calibration: { ...first, check: null, checkSkipped: 'no room left under the 200-request cap' } }, null);
    expect(skipped).toContain('Second judge not calibrated this run: no room left under the 200-request cap.');
  });
});
