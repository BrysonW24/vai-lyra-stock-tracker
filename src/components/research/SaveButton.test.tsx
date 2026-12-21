// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SaveButton } from './SaveButton';

const queue = vi.hoisted(() => ({ saved: false }));
vi.mock('@/lib/research-queue', () => ({
  QUEUE_EVENT: 'research-queue-changed',
  isSaved: () => queue.saved,
  toggleSave: () => (queue.saved = !queue.saved),
}));

describe('ticker research action (V4-029)', () => {
  it('keeps its words in both states: pressed, with a tick in the bookmark, says it is saved', () => {
    queue.saved = false;
    render(<SaveButton symbol="NVDA" />);
    const button = screen.getByRole('button', { name: 'Save for research' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.querySelector('.lucide-bookmark-check')).toBeNull();
    fireEvent.click(button);
    const saved = screen.getByRole('button', { name: 'Save for research' });
    expect(saved.getAttribute('aria-pressed')).toBe('true');
    expect(saved.querySelector('.lucide-bookmark-check')).toBeTruthy();
    fireEvent.click(saved);
    expect(saved.getAttribute('aria-pressed')).toBe('false');
  });
});
