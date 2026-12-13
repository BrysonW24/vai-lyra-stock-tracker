/**
 * The research agent and the paper bot's readiness verdict now answer on the free pool of open models,
 * so their free text gets the guard chat and the brief already run (guardProse): a sentence with an
 * invented figure - in digits or spelled out - or a forecast is removed, advice blocks, and a field the
 * guard empties fails the strict schema, so an answer that hinged on what was cut is refused.
 */
import { describe, expect, it } from 'vitest';
import { judgeAgentOutput } from '../run-agent';

const GROUNDING = 'AGI infrastructure theme: demand for accelerators and networking. NVIDIA designs accelerators used in AI training; supply depends on advanced packaging.';

const research = (summary: string, keyPoints: string[] = ['Designs accelerators used in AI training']) =>
  JSON.stringify({ summary, keyPoints, citations: ['company:NVDA'], confidence: 0.6 });

const readiness = (reasons: string[], missingEvidence: string[] = ['A confirming momentum signal']) =>
  JSON.stringify({ readiness: 'research_only', reasons, missingEvidence, citations: ['company:NVDA'], confidence: 0.5 });

describe('guardProse on the agents\' prose fields', () => {
  it('passes a grounded answer untouched', () => {
    const out = judgeAgentOutput('research_analyst', research('Supply depends on advanced packaging.'), GROUNDING);
    expect(out.status).toBe('ok');
    expect(out.status === 'ok' && (out.value as { summary: string }).summary).toBe('Supply depends on advanced packaging.');
    expect(out.flags ?? []).toEqual([]);
  });

  it('removes a forecasting sentence and says so in the flags', () => {
    const out = judgeAgentOutput('research_analyst', research('Supply depends on advanced packaging. The shares will rise next quarter.'), GROUNDING);
    expect(out.status).toBe('ok');
    const summary = out.status === 'ok' ? (out.value as { summary: string }).summary : '';
    expect(summary).toBe('Supply depends on advanced packaging.');
    expect((out.flags ?? []).some((flag) => flag.startsWith('prediction:'))).toBe(true);
  });

  it('removes a spelled-out figure the evidence never gave', () => {
    const out = judgeAgentOutput('research_analyst', research('Supply depends on advanced packaging. Accelerator demand doubled.'), GROUNDING);
    expect(out.status).toBe('ok');
    expect(out.status === 'ok' && (out.value as { summary: string }).summary).toBe('Supply depends on advanced packaging.');
    expect(out.flags).toContain('stripped:figure');
  });

  it('refuses when the guard empties a required field', () => {
    const out = judgeAgentOutput('research_analyst', research('The shares will rise next quarter.'), GROUNDING);
    expect(out.status).not.toBe('ok');
  });

  it('refuses when the guard empties a list item rather than showing the list with a hole in it', () => {
    const out = judgeAgentOutput('trade_readiness', readiness(['The evidence describes the business', 'Volume tripled on the turn']), GROUNDING);
    expect(out.status).not.toBe('ok');
  });

  it('still refuses advice in any field', () => {
    const out = judgeAgentOutput('trade_readiness', readiness(['You should buy NVDA now']), GROUNDING);
    expect(out.status).toBe('refused');
  });

  it('leaves the verdict, ids and confidence to the strict schema', () => {
    const out = judgeAgentOutput('trade_readiness', readiness(['The evidence describes the business but not what confirms the turn']), GROUNDING);
    expect(out.status).toBe('ok');
    expect(out.status === 'ok' && out.value).toMatchObject({ readiness: 'research_only', citations: ['company:NVDA'], confidence: 0.5 });
  });
});
