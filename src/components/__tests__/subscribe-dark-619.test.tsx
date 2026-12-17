// @vitest-environment jsdom
/**
 * Row 619 (dark walk V9-D002): /subscribe stayed one light panel on a device set to dark. It then
 * shipped its own dark overrides for its light colour literals. Rewritten for the kit page: the page
 * has no light literals left and no overrides to keep in step. It sits on the app's ground and draws
 * in theme tokens, so it follows light and dark like every other screen, on the sign-up and on each
 * link result.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, prefetch: () => {} }),
  usePathname: () => '/subscribe',
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(cleanup);

// The light literals the old page and form were written in.
const LIGHT = /^(?:[a-z-]+:)*(?:bg-\[#F7F6F2\]|text-\[#0E1E3A\]|text-\[#5A6B82\]|text-\[#1E63FF\]|text-\[#8a5a10\]|bg-white(?:\/\d+)?|border-white\/\d+|border-\[#0E1E3A\]\/\d+|via-white|text-\[#[0-9A-Fa-f]{6}\]|bg-\[#[0-9A-Fa-f]{6}\])$/;

async function renderSubscribe(params: Record<string, string> = {}) {
  const page = await import('@/app/subscribe/page');
  return render(<>{await page.default({ searchParams: Promise.resolve(params) })}</>).container;
}

describe('/subscribe follows the theme (row 619)', () => {
  it('sits on the app ground with no page-level colour overrides', async () => {
    const container = await renderSubscribe();
    expect(container.querySelector('main')?.classList.contains('bg-ground')).toBe(true);
    expect(container.querySelector('main style')).toBeNull();
  });

  it('draws no light colour literal on the sign-up or any link result', async () => {
    for (const params of [{}, { confirmed: '0' }, { confirmed: '1' }, { unsubscribed: '1' }, { unsubscribed: '0' }] as Record<string, string>[]) {
      const container = await renderSubscribe(params);
      const uses = [...container.querySelectorAll('*')].flatMap((el) => [...el.classList].filter((cls) => LIGHT.test(cls)).map((cls) => `${el.tagName} ${cls}`));
      expect(uses, JSON.stringify(params)).toEqual([]);
      cleanup();
    }
    // The check is not empty: the old ground would be caught.
    expect(LIGHT.test('bg-[#F7F6F2]')).toBe(true);
  });
});
