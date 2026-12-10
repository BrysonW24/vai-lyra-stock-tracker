// @vitest-environment jsdom
/**
 * Board row 528. The two "Dismiss" buttons the small-button pass missed: the AI offer card's and the
 * rating prompt's. Each is a 28px square, and a 44px square on a phone.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiOfferCard } from '@/components/AiOfferCard';
import { RatingPrompt } from '@/components/RatingPrompt';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const expectSquare = (button: HTMLElement) => {
  const classes = (button.getAttribute('class') ?? '').split(/\s+/);
  for (const cls of ['h-7', 'w-7', 'max-md:h-11', 'max-md:w-11']) expect(classes, cls).toContain(cls);
};

describe('Dismiss buttons', () => {
  it('on the AI offer card is 28px square, 44px on a phone', async () => {
    render(<AiOfferCard />);
    expectSquare(await screen.findByRole('button', { name: 'Dismiss' }));
  });

  it('on the rating prompt is 28px square, 44px on a phone', async () => {
    // First seen long enough ago for the prompt to be due.
    localStorage.setItem('lyra_first_seen', '2026-01-01T00:00:00.000Z');
    render(<RatingPrompt />);
    expectSquare(await screen.findByRole('button', { name: 'Dismiss' }));
  });
});
