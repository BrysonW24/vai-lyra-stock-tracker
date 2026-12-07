// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CommandCentreAnimation } from '../CommandCentreAnimation';
import { ModelsAnimation } from '../ModelsAnimation';
import { MomentumAnimation } from '../MomentumAnimation';
import { PaperBotAnimation } from '../PaperBotAnimation';

vi.mock('@/lib/activation/animationTiming', async (original) => ({
  ...(await original<typeof import('@/lib/activation/animationTiming')>()),
  prefersReducedMotion: () => true,
}));
vi.mock('@/components/IntelligenceTicker', () => ({ IntelligenceTicker: () => null }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

afterEach(() => {
  cleanup();
});

describe('setup scenes with invented figures', () => {
  it.each([
    ['momentum', MomentumAnimation],
    ['console', CommandCentreAnimation],
    ['paper bot', PaperBotAnimation],
    ['models', ModelsAnimation],
  ])('%s says the figures are an example', (_name, Scene) => {
    render(<Scene />);
    expect(screen.getByText('Example')).toBeTruthy();
    expect(screen.getByText('Made-up figures, not live data')).toBeTruthy();
  });
});
