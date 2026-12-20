// @vitest-environment jsdom
/** A saved row names its close by the exchange's session day (the ticker page's day), not the day the price was read. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));

import { ResearchQueueView, type CurrentSnapshot } from '@/components/research/ResearchQueueView';
import { toggleSave } from '@/lib/research-queue';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

// The screen checks a close against the clock, so the clock is held at the morning this price was read: Thu 17 Dec, 9:30am Sydney.
const READ_AT = new Date('2026-12-16T22:30:00Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: READ_AT });
  installMemoryStorage();
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ actions: { AAA: { splits: [] } } })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

// Read on the morning of Thu 17 Dec (Sydney), from the finished session of Wed 16 Dec in New York.
const read: Record<string, CurrentSnapshot> = {
  AAA: { score: 72, scoreDelta: 1, close: 110, closeAt: '2026-12-16T21:30:00Z', priceDay: '2026-12-16', priceFinal: true, companyName: 'Triple A', status: 'watch' },
};

describe('/saved close day', () => {
  it('says Wed 16 Dec on the row and under the list, never the 17th the price was read', async () => {
    toggleSave({ symbol: 'AAA', kind: 'ticker', savedScore: 60, savedPrice: 100, savedAt: new Date().toISOString() });
    const { container } = render(<ResearchQueueView current={read} />);
    await waitFor(() => expect(container.textContent).toContain('Scores at the last close, Wed 16 Dec'));
    fireEvent.click(screen.getByText('Triple A'));
    expect(container.textContent).toContain('Scan, Wed 16 Dec');
    expect(container.textContent).not.toMatch(/Scan, 17/);
  });
});
