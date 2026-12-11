// @vitest-environment jsdom
/** The intro tour before setup is a tour, so its count is not read as setup progress. */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActivationSequence } from '@/components/activation/ActivationSequence';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));
afterEach(cleanup);
Object.defineProperty(window, 'matchMedia', {
  value: (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }),
  configurable: true,
});

describe('the intro tour count', () => {
  it('says Tour 1 of 4, not Step 1 of 4', () => {
    const text = render(<ActivationSequence mode="intro" onDone={() => {}} />).container.textContent ?? '';
    expect(text).toContain('Tour 1 of 4');
    expect(text).not.toContain('Step 1 of 4');
  });

  it('teaches only what can be used today: no trading bot and no six-model engine', () => {
    const view = render(<ActivationSequence mode="intro" onDone={() => {}} />);
    let seen = view.container.textContent ?? '';
    for (let i = 0; i < 3; i++) {
      const next = [...view.container.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Continue'));
      if (!next) break;
      fireEvent.click(next);
      seen += view.container.textContent ?? '';
    }
    expect(seen).not.toMatch(/trading bot|six-model|six model|paper bot/i);
    expect(seen).toContain('Build your command centre');
  });
});
