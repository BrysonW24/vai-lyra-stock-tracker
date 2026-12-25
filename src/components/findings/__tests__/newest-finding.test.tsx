// @vitest-environment jsdom
/** What leads What Lyra found: how many current findings are in the reader's newest alerts, above the chips. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/findings',
  useSearchParams: () => new URLSearchParams(),
}));

import { FindingsFeed } from '@/components/findings/FindingsFeed';
import { NewestFinding, findingsLead } from '@/components/findings/NewestFinding';
import { DEMO_FINDINGS } from '@/lib/findings/demo-findings';
import type { Finding } from '@/lib/findings/types';

afterEach(cleanup);
const card = () => document.querySelector('[data-findings-lead]');
const words = (node: Element | null) => (node?.textContent ?? '').replace(/\u00a0/g, ' ');
const base = DEMO_FINDINGS[0]!;
const found = (id: string, symbol: string, createdAt: string, replacedOn?: string): Finding => ({ ...base, id, symbol, createdAt, replacedOn });
// Midday UTC is the same Sydney day whatever zone the machine is in.
const A = found('a', 'AAA', '2026-12-10T02:00:00Z');
const B = found('b', 'BBB', '2026-12-12T02:00:00Z');
const OLD = found('c', 'AAA', '2026-12-01T02:00:00Z', '2026-12-10T02:00:00Z');

describe('the lead of What Lyra found', () => {
  it('counts current findings, those about the reader names, and the newest day', () => {
    expect(findingsLead([A, B, OLD], ['AAA'])).toEqual({ count: 2, mine: 1, newest: '2026-12-12T02:00:00Z' });
  });

  it('says nothing about the reader names when none are known', () => {
    expect(findingsLead([A, B], [])).toEqual({ count: 2, mine: null, newest: '2026-12-12T02:00:00Z' });
  });

  it('is nothing with no current finding', () => {
    expect(findingsLead([], ['AAA'])).toBeNull();
    expect(findingsLead([OLD], ['AAA'])).toBeNull();
  });

  it('writes the count, the names and the day', () => {
    render(<NewestFinding findings={[A, B, OLD]} symbols={['AAA']} />);
    expect(words(card())).toContain('In your newest alerts');
    expect(card()?.querySelector('.font-mono')?.textContent).toBe('2');
    expect(words(card())).toContain('current findings');
    expect(words(card())).toContain('1 about your names · Newest 12 Dec');
  });

  it('leaves the names out when none are known', () => {
    render(<NewestFinding findings={[A]} symbols={[]} />);
    expect(words(card())).toContain('In your newest alerts');
    expect(words(card())).toMatch(/1\s*current finding(?!s)/);
    expect(words(card())).toContain('Newest 10 Dec');
    expect(words(card())).not.toContain('your names');
  });
});

describe('What Lyra found', () => {
  it('opens on the count above the chips when the findings are the reader own', () => {
    render(<FindingsFeed findings={[A, B]} />);
    const chips = screen.getByRole('group', { name: 'Findings' });
    expect(card()?.querySelector('.font-mono')?.textContent).toBe('2');
    expect(Boolean(card()!.compareDocumentPosition(chips) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });

  it('draws no count over the examples', () => {
    render(<FindingsFeed />);
    expect(card()).toBeNull();
  });
});
