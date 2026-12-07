// @vitest-environment jsdom
/** "Since saved" must be worked out from the saved snapshot, and say n/a when there is nothing to compare. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ResearchQueueView, type CurrentSnapshot } from '@/components/research/ResearchQueueView';
import { loadQueue, toggleSave } from '@/lib/research-queue';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

beforeEach(installMemoryStorage);
afterEach(cleanup);

const now: Record<string, CurrentSnapshot> = {
  AAA: { score: 72, scoreDelta: 1, close: 110, companyName: 'Triple A', status: 'watch' },
};
const save = (symbol: string) =>
  toggleSave({ symbol, kind: 'ticker', savedScore: 60, savedPrice: 100, savedAt: new Date().toISOString() });
const since = () => screen.getByText(/Since saved:/).textContent;

describe('ResearchQueueView', () => {
  it('says the queue is empty before anything is saved', () => {
    render(<ResearchQueueView current={now} />);
    expect(screen.getByText('Your research queue is empty')).toBeTruthy();
  });

  it('shows the score and price move since the name was saved', () => {
    save('AAA');
    render(<ResearchQueueView current={now} />);
    expect(since()).toBe('Since saved: score +12 · +10.0% price');
  });

  it('says n/a for a saved name that is not in the current scan', () => {
    save('ZZZ');
    render(<ResearchQueueView current={now} />);
    expect(since()).toBe('Since saved: score n/a');
  });

  it('keeps a note and removes a name on request', () => {
    save('AAA');
    render(<ResearchQueueView current={now} />);
    fireEvent.blur(screen.getByPlaceholderText('Add a note...'), { target: { value: 'wait for earnings' } });
    expect(loadQueue()[0].note).toBe('wait for earnings');

    fireEvent.click(screen.getByRole('button', { name: 'Remove AAA' }));
    expect(loadQueue()).toEqual([]);
    expect(screen.getByText('Your research queue is empty')).toBeTruthy();
  });
});
