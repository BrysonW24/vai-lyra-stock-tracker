// @vitest-environment jsdom
/** Row 415 (second pass): Home's Dismiss buttons and the "All catalysts" link are 44px targets on a phone. */
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));
vi.mock('@/components/AiInsightStep', () => ({ AiInsightStep: () => null }));

import { AiOfferCard } from '@/components/AiOfferCard';

afterEach(cleanup);

describe('Dismiss buttons on a phone', () => {
  it('the AI offer card dismiss is 44px (h-11 w-11) below the sm breakpoint', async () => {
    window.localStorage.removeItem('lyra.aiOffer.dismissed');
    const { container } = render(<AiOfferCard />);
    await waitFor(() => expect(container.querySelector('button[aria-label="Dismiss"]')).toBeTruthy());
    const cls = container.querySelector('button[aria-label="Dismiss"]')!.className;
    expect(cls).toContain('h-11');
    expect(cls).toContain('w-11');
    expect(cls).not.toMatch(/(^|\s)h-6(\s|$)/);
  });
});
