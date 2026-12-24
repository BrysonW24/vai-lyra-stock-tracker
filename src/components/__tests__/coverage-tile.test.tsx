// @vitest-environment jsdom
/** The console's Coverage face states the sectors the scanned names span, not one hand-written sector. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PrivacyPage from '@/app/privacy/page';

// Back goes to the last Lyra page, else /welcome (PageHeader backFallback), so the page reads the router.
vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }));

afterEach(cleanup);

describe('the privacy page', () => {
  it('has a privacy page that does not say only US tech is tracked', () => {
    const shown = render(<PrivacyPage />).container.textContent;
    expect(shown).toContain('research software for tracking stock momentum.');
    expect(shown).not.toMatch(/US technology-stock/);
  });
});
