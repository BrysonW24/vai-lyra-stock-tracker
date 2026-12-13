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
});
