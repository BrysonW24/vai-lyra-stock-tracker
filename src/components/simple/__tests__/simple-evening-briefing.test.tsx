// @vitest-environment jsdom
/**
 * Home's Evening briefing card (off by default). It asks for the newest stored briefing only while
 * the reader has it on, tells loading, nothing stored, could not read and the briefing apart, dates
 * what it shows, and no longer shows one that has stopped as the latest.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandLayout } from '@/components/CommandLayout';
import { HomeEveningBriefing, SimpleEveningBriefing } from '@/components/simple/SimpleEveningBriefing';
import { HOME_WIDGETS } from '@/lib/command-layout';
import type { BriefingCard } from '@/lib/briefing';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const CARD: BriefingCard = {
  date: '2026-12-17',
  generatedAt: '2026-12-17T09:40:00.000Z',
  count: 5,
  items: [
    { headline: 'Chip maker wins a large order', ticker: 'NVDA', label: 'Chips', source: 'Reuters' },
    { headline: 'Cloud spending rises again', ticker: '', label: 'Cloud', source: 'Bloomberg' },
    { headline: 'A new data centre is approved', ticker: '', label: 'Data centres', source: 'AFR' },
  ],
};

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  installMemoryStorage();
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'America/New_York' } as Intl.ResolvedDateTimeFormatOptions);
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const briefingCalls = () => fetchMock.mock.calls.filter(([url]) => String(url) === '/api/updates/briefing/latest');
const settle = () => act(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
});
const sections = () => [{ id: 'markets-tape', node: <p>tape</p> }, { id: 'evening-briefing', node: <HomeEveningBriefing /> }];

describe('Evening briefing on Home', () => {
  it('is off until the reader adds it, and an off card sends no request', async () => {
    expect(HOME_WIDGETS['evening-briefing'].on).toBeUndefined();
    render(<CommandLayout sections={sections()} />);
    await settle();
    expect(document.querySelector('[data-widget="evening-briefing"]')).toBeNull();
    expect(briefingCalls()).toHaveLength(0);
  });

  it('asks once when the reader turns it on, and shows the headlines', async () => {
    fetchMock.mockResolvedValue(answer({ ok: true, status: 'stored', briefing: CARD }));
    render(<CommandLayout sections={sections()} />);
    fireEvent.click(screen.getByText('Customise'));
    fireEvent.click(document.querySelector('[role="dialog"] button[aria-label="Add Evening briefing"]') as HTMLButtonElement);
    await settle();
    expect(briefingCalls()).toHaveLength(1);
    const card = document.querySelector('[data-widget="evening-briefing"]') as HTMLElement;
    expect(card.textContent).toContain('Chip maker wins a large order');
    expect(card.textContent).toContain('NVDA · Chips · Reuters');
    expect(card.textContent).toContain('Written by AI');
  });

  it('says it could not read, never that none is published, and Try again asks again', async () => {
    fetchMock.mockResolvedValueOnce(answer({ ok: false, reason: 'store_unavailable' }, 503));
    fetchMock.mockResolvedValueOnce(answer({ ok: true, status: 'stored', briefing: CARD }));
    render(<HomeEveningBriefing />);
    await settle();
    expect(document.body.textContent).toContain('Could not read the stored briefing.');
    expect(document.body.textContent).not.toContain('No briefing published yet');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await settle();
    expect(briefingCalls()).toHaveLength(2);
    expect(document.body.textContent).toContain('Cloud spending rises again');
  });

  it('treats a network failure as could not read', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    render(<HomeEveningBriefing />);
    await settle();
    expect(document.body.textContent).toContain('Could not read the stored briefing.');
  });

  it('says plainly when none is published yet', async () => {
    fetchMock.mockResolvedValue(answer({ ok: true, status: 'empty' }));
    render(<HomeEveningBriefing />);
    await settle();
    expect(document.body.textContent).toContain('No briefing published yet.');
    expect(document.body.textContent).not.toContain('Could not read');
  });

  it('holds the briefing shape while it loads: the same rows and a two-line foot, blank', () => {
    const { container } = render(<SimpleEveningBriefing read={{ status: 'loading' }} />);
    expect(container.querySelectorAll('[data-briefing-placeholder] > li')).toHaveLength(CARD.items.length);
    expect(container.querySelectorAll('[data-briefing-placeholder-foot] > p')).toHaveLength(2);
  });

  it('dates when it was published in Sydney time, with the item count', () => {
    const { container } = render(<SimpleEveningBriefing read={{ status: 'stored', briefing: CARD }} nowMs={Date.parse('2026-12-18T01:00:00Z')} />);
    expect(container.textContent).toContain('Published 17 Dec 2026, 8:40 pm Sydney time.');
    expect(container.textContent).toContain('5 items, each checked against its source.');
    expect(container.textContent?.toLowerCase()).not.toContain('today');
  });

  it('shows one more than four days old as stopped, as Updates does, not as the latest', () => {
    const { container } = render(<SimpleEveningBriefing read={{ status: 'stored', briefing: CARD }} nowMs={Date.parse('2026-12-24T01:00:00Z')} />);
    expect(container.textContent).toContain('None since Thu 17 Dec.');
    expect(container.textContent).not.toContain('Chip maker wins a large order');
  });
});
