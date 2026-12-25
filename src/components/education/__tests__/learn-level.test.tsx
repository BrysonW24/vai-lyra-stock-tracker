// @vitest-environment jsdom
/**
 * The level chosen on Your learning path is kept on this device: the path opens on it again, Your
 * progress shows it, and the setup answers (which also shape how the AI words things) are not rewritten.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => '/education/path', useSearchParams: () => new URLSearchParams() }));

import { ProgressScreen } from '@/components/education/LearnProgressViews';
import { LearningPath } from '@/components/education/LearningPath';
import { buildLocalCopy, clearAllLocalData } from '@/lib/account';
import { LEARN_LEVEL_KEY, chosenLearnLevel, loadLearnLevel, saveLearnLevel } from '@/lib/learn-level';
import { loadOnboardingSummary, saveOnboardingSummary } from '@/lib/onboarding-summary';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(installMemoryStorage);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const pressed = () => screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);
const setup = (experienceLevel: 'beginner' | 'intermediate' | 'advanced' | 'professional') =>
  saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, experienceLevel });

describe('the level store', () => {
  it('is the setup answer until a level is chosen, and beginner with no answer', () => {
    expect(loadLearnLevel()).toBe('beginner');
    setup('professional');
    expect(chosenLearnLevel()).toBeNull();
    expect(loadLearnLevel()).toBe('advanced');
    expect(saveLearnLevel('intermediate')).toBe(true);
    expect(loadLearnLevel()).toBe('intermediate');
  });

  it('ignores a stored word that is not a level', () => {
    setup('intermediate');
    window.localStorage.setItem(LEARN_LEVEL_KEY, 'expert');
    expect(chosenLearnLevel()).toBeNull();
    expect(loadLearnLevel()).toBe('intermediate');
  });
});

describe('choosing a level on the learning path', () => {
  it('keeps it: the path opens on it again and Your progress shows it', async () => {
    setup('beginner');
    const first = render(<LearningPath />);
    expect(pressed()).toEqual(['Beginner']);
    fireEvent.click(screen.getByRole('button', { name: 'Advanced' }));
    expect(pressed()).toEqual(['Advanced']);
    expect(window.localStorage.getItem(LEARN_LEVEL_KEY)).toBe('advanced');
    first.unmount();

    const again = render(<LearningPath />);
    expect(pressed()).toEqual(['Advanced']);
    expect(screen.getByText('Market regimes')).toBeTruthy();
    again.unmount();

    render(<ProgressScreen />);
    const row = await screen.findByRole('link', { name: /Level/ });
    expect(row.textContent).toContain('Advanced');
    expect(row.getAttribute('href')).toBe('/education/path');
    // The row no longer says where the level came from: it may now be the reader's own choice here.
    expect(row.textContent).not.toContain('setup answers');
  });

  it('never rewrites the setup answers', () => {
    setup('beginner');
    render(<LearningPath />);
    fireEvent.click(screen.getByRole('button', { name: 'Intermediate' }));
    expect(loadOnboardingSummary()?.experienceLevel).toBe('beginner');
  });

  it('opens on Beginner from the walkthrough link and keeps the level chosen before', () => {
    saveLearnLevel('advanced');
    window.history.replaceState(null, '', '/education/path?track=beginner');
    try {
      render(<LearningPath />);
      expect(pressed()).toEqual(['Beginner']);
      expect(loadLearnLevel()).toBe('advanced');
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it('still shows the level when this device will not store it, and Your progress keeps the one it has', () => {
    setup('beginner');
    render(<LearningPath />);
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('storage is full');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Advanced' }));
    expect(pressed()).toEqual(['Advanced']);
    expect(screen.getByText('Market regimes')).toBeTruthy();
    expect(loadLearnLevel()).toBe('beginner');
  });

  it('Your progress shows the setup level until one is chosen', async () => {
    setup('intermediate');
    render(<ProgressScreen />);
    expect((await screen.findByRole('link', { name: /Level/ })).textContent).toContain('Intermediate');
  });
});

describe('the registers', () => {
  it('"Clear this device" removes the chosen level, and the local copy carries it', () => {
    saveLearnLevel('advanced');
    expect(buildLocalCopy(window.localStorage, new Date('2026-12-24T00:00:00Z')).data[LEARN_LEVEL_KEY]).toBe('advanced');
    act(() => clearAllLocalData());
    expect(window.localStorage.getItem(LEARN_LEVEL_KEY)).toBeNull();
  });
});
