// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CardErrorBoundary } from '@/components/CardErrorBoundary';

describe('card failure isolation', () => {
  it('keeps a sibling visible and offers a retry that remounts the card', () => {
    let fail = true;
    function Card() {
      if (fail) throw new Error('card failed');
      return <p>Card recovered</p>;
    }
    const silence = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      render(<><CardErrorBoundary><Card /></CardErrorBoundary><p>Next card still works</p></>);
      expect(screen.getByText('This part did not load.')).toBeTruthy();
      expect(screen.getByText('Next card still works')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Try again' }).className).toContain('min-h-11');
      fail = false;
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(screen.getByText('Card recovered')).toBeTruthy();
      expect(screen.getByText('Next card still works')).toBeTruthy();
    } finally {
      silence.mockRestore();
    }
  });
});
