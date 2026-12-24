// @vitest-environment jsdom
import { createHash } from 'node:crypto';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PrivacyPage from '../page';
import { POLICY } from '../policy-date';

// Back goes to the last Lyra page, else /welcome (PageHeader backFallback), so the page reads the router.
vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** The words a reader sees, with the date itself taken out. */
function wording(): string {
  const { container } = render(<PrivacyPage />);
  return (container.textContent ?? '').replace(`Last updated ${POLICY.updated}`, '').replace(/\s+/g, ' ').trim();
}

describe('the privacy page date', () => {
  it('does not move with the calendar', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2031-05-05T00:00:00Z') });
    expect(render(<PrivacyPage />).container.textContent).toContain(`Last updated ${POLICY.updated}`);
  });

  it('is changed along with the words', () => {
    const fingerprint = createHash('sha256').update(wording()).digest('hex').slice(0, 16);
    expect(
      POLICY.fingerprint,
      `The policy words changed. In src/app/privacy/policy-date.ts set updated to today and fingerprint to '${fingerprint}'.`,
    ).toBe(fingerprint);
  });
});
