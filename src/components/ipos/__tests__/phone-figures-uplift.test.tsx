// @vitest-environment jsdom
/** A phone listing prints only the figures Lyra has: each missing one is left out, never shown as a dash. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/ipos' }));

import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { getIpos } from '@/lib/ipos';

afterEach(cleanup);

const first = (patch: Record<string, unknown>) => [{ ...getIpos()[0]!, valuationUsdM: Number.NaN, proceedsUsdM: Number.NaN, returnSinceIpoPct: undefined, ...patch }] as ReturnType<typeof getIpos>;
const line = (ipos: ReturnType<typeof getIpos>) => {
  const { container } = render(<IpoExplorer ipos={ipos} source="live" updatedAt="2026-12-09T00:00:00Z" />);
  return container.querySelector('.md\\:hidden button p.mt-2')?.textContent ?? null;
};

describe('phone listing figures', () => {
  it('prints no line when there are no figures', () => expect(line(first({}))).toBeNull());
  it('prints only the return when that is all there is', () => expect(line(first({ returnSinceIpoPct: 12.5 }))).toBe('+12.5%'));
  it('prints the figures it has, in order, with no dashes', () => {
    const text = line(first({ proceedsUsdM: 1200, returnSinceIpoPct: -3 }));
    expect(text).toMatch(/^Raised .+ · -3\.0%$/);
    expect(text).not.toContain('Val');
    expect(text).not.toMatch(/ - /);
  });
});
