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
  it('names the research queue in both button states', () => {
    queue.saved = false;
    render(<SaveButton symbol="NVDA" />);
    const button = screen.getByRole('button', { name: 'Save for research' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(button);
    expect(screen.getByRole('button', { name: 'Saved for research' }).getAttribute('aria-pressed')).toBe('true');
  });
});
