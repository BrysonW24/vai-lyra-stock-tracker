// @vitest-environment jsdom
/** The intro tour before setup is a tour, so its count is not read as setup progress. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActivationSequence } from '@/components/activation/ActivationSequence';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));
afterEach(cleanup);
Object.defineProperty(window, 'matchMedia', {
  value: (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }),
  configurable: true,
});

describe('the intro tour count', () => {
  it('says Tour 1 of 6, not Step 1 of 6', () => {
    const text = render(<ActivationSequence mode="intro" onDone={() => {}} />).container.textContent ?? '';
    expect(text).toContain('Tour 1 of 6');
    expect(text).not.toContain('Step 1 of 6');
  });
});
