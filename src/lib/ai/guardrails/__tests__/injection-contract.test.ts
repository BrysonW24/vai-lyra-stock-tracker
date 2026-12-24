/**
 * contracts/guardrails/injection.json is how the workers read this screen's rules (outside_text.py). It is generated
 * from injection.ts, so a rule changed here and not there fails now rather than leaving the workers behind.
 */
import { describe, expect, it } from 'vitest';
import contract from '../../../../../contracts/guardrails/injection.json';
import { EXTERNAL_DATA_FENCE_END, EXTERNAL_DATA_FENCE_START, INJECTION_PATTERNS, isolateExternalContent } from '../injection';

const RUN = 'run node scripts/sync-injection-contract.mjs, then node scripts/check-guard-lock.mjs --write';

describe('the shared contract for outside text, on the app side', () => {
  it('holds every rule as it is here', () => {
    expect(contract.patterns, RUN).toEqual(INJECTION_PATTERNS);
  });

  it('fences the way this side does', () => {
    expect([contract.fence_start, contract.notice, 'News.', contract.fence_end].join('\n'), RUN).toBe(isolateExternalContent('News.').fenced);
    expect([contract.fence_start, contract.fence_end]).toEqual([EXTERNAL_DATA_FENCE_START, EXTERNAL_DATA_FENCE_END]);
  });

  it.each(contract.vectors)('screens as recorded: $text', ({ text, flagged, screened }) => {
    const result = isolateExternalContent(text);
    expect(result.flagged).toEqual(flagged);
    expect(result.fenced).toBe([contract.fence_start, contract.notice, screened, contract.fence_end].join('\n'));
  });
});
