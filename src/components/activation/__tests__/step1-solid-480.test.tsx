// @vitest-environment jsdom
/**
 * Row 480 (V5-004): first-run step 1 stayed faint for 3 to 7s on a phone, because its fades were JS
 * timers that only started after hydration. Now they are CSS from first paint, the last element is
 * solid by 1s, and reduced motion shows everything at once. Renders the real step.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChooseMarketAnimation } from '../ChooseMarketAnimation';
import { PORTFOLIO_EXAMPLE, WATCHLIST_EXAMPLE } from '@/lib/activation/activationSteps';
import { sceneOneSolidBy } from '@/lib/activation/animationTiming';

const reduce = (on: boolean) => {
  window.matchMedia = ((q: string) => ({ matches: on && q.includes('reduce'), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
};

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('first-run step 1 is solid within a second (row 480)', () => {
  it('ends every entrance (search, cards, every chip) before 1000ms', () => {
    expect(sceneOneSolidBy(PORTFOLIO_EXAMPLE.length + WATCHLIST_EXAMPLE.length)).toBeLessThan(1000);
    expect(sceneOneSolidBy(50)).toBeLessThan(1000);
  });

  it('starts no element at opacity 0 from a JS timer, and each entrance ends by 1s', () => {
    reduce(false);
    const { container } = render(<ChooseMarketAnimation />);
    expect(container.querySelector('.opacity-0')).toBeNull();
    const rising = [...container.querySelectorAll<HTMLElement>('.lyra-rise')];
    expect(rising.length).toBeGreaterThan(3);
    for (const el of rising) expect(parseFloat(el.style.animationDelay) + parseFloat(el.style.animationDuration)).toBeLessThan(1000);
  });

  it('shows everything at once with reduced motion', () => {
    reduce(true);
    const { container } = render(<ChooseMarketAnimation />);
    expect(container.querySelector('.opacity-0')).toBeNull();
    expect(container.querySelectorAll('.terminal-panel-soft.lyra-rise')).toHaveLength(0);
  });
});
