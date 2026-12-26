// @vitest-environment jsdom
/** Board row 441: each setup step is one idea at a readable size - not crowded cards, 3+ tile rows, tables or tiny text. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChooseMarketAnimation } from '../ChooseMarketAnimation';
import { CommandCentreAnimation } from '../CommandCentreAnimation';
import { ModelsAnimation } from '../ModelsAnimation';
import { MomentumAnimation } from '../MomentumAnimation';
import { PaperBotAnimation } from '../PaperBotAnimation';

vi.mock('@/lib/activation/animationTiming', async (original) => ({
  ...(await original<typeof import('@/lib/activation/animationTiming')>()),
  prefersReducedMotion: () => true,
}));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

afterEach(cleanup);

const SCENES = [
  ['choose market', ChooseMarketAnimation, 3],
  ['momentum', MomentumAnimation, 2],
  ['console', CommandCentreAnimation, 2],
  ['paper bot', PaperBotAnimation, 2],
  ['models', ModelsAnimation, 2],
] as const;

describe('setup steps at phone width', () => {
  it.each(SCENES)('%s: no tile row of three or more, no table, nothing sized under 11px', (_n, Scene) => {
    const { container } = render(<Scene />);
    const html = container.innerHTML;
    // An unprefixed grid-cols-3+ is a phone-width row of 3+ tiles; md:/sm: prefixed ones are not.
    expect(html).not.toMatch(/(^|[\s"])grid-cols-[3-9]/);
    expect(container.querySelector('table')).toBeNull();
    expect(html).not.toMatch(/text-\[(\d|10)px\]/);
    expect(html).not.toContain('Buy Review');
  });

  it.each(SCENES)('%s: no more panels than the idea needs', (_n, Scene, max) => {
    const { container } = render(<Scene />);
    expect(container.querySelectorAll('.terminal-panel').length).toBeLessThanOrEqual(max + 1);
  });

  it('the console step lists its signals in stacked rows with a neutral example status', () => {
    const { container, getAllByRole } = render(<CommandCentreAnimation />);
    expect(getAllByRole('listitem')).toHaveLength(3);
    expect(container.textContent).toContain('Strengthening');
    expect(container.textContent).toContain('Made-up figures');
    expect(container.textContent).toContain('A reading list: not yet shown to beat the average stock.');
  });
});
