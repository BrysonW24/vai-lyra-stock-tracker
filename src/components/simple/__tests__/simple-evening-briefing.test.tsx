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
import { briefingCard, briefingStamp, type Briefing, type BriefingCard } from '@/lib/briefing';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

const CARD: BriefingCard = {
  date: '2026-12-17',
  generatedAt: '2026-12-17T09:40:00.000Z',
  count: 5,
  items: [
    { story: '2026-12-17.a1', headline: 'Chip maker wins a large order', company: 'Nvidia', ticker: 'NVDA', label: 'Chips' },
    { story: '2026-12-17.b2', headline: 'Cloud spending rises again', company: '', ticker: '', label: 'Cloud' },
  ],
};

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  // Fri 18 Dec 2026, noon in Sydney. Only the clock is held; timers run.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-18T01:00:00Z'));
  installMemoryStorage();
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'America/New_York' } as Intl.ResolvedDateTimeFormatOptions);
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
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
    expect(card.textContent).toContain('NVDA · Nvidia · Chips');
    expect([...card.querySelectorAll('li a')].map((link) => link.getAttribute('href'))).toEqual(['/briefing?story=2026-12-17.a1', '/briefing?story=2026-12-17.b2']);
  });

  it('says it could not read, never that none is published, and Try again asks again', async () => {
    fetchMock.mockResolvedValueOnce(answer({ ok: false, reason: 'store_unavailable' }, 503));
    fetchMock.mockResolvedValueOnce(answer({ ok: true, status: 'stored', briefing: CARD }));
    render(<HomeEveningBriefing />);
    await settle();
    expect(document.body.textContent).toContain('Could not read the stored briefing.');
    expect(document.body.textContent).not.toContain('None published yet');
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
    expect(screen.getByText('None published yet')).toBeTruthy();
    expect(document.body.textContent).not.toContain('Could not read');
  });

  it('holds the briefing shape while it loads: the same rows, blank', () => {
    const { container } = render(<SimpleEveningBriefing read={{ status: 'loading' }} />);
    expect(container.querySelectorAll('[data-briefing-placeholder] > li')).toHaveLength(CARD.items.length);
  });

  it('says when it was published, in Sydney time', () => {
    const { container } = render(<SimpleEveningBriefing read={{ status: 'stored', briefing: CARD }} nowMs={Date.parse('2026-12-18T01:00:00Z')} />);
    expect(screen.getByText('Thu 17 Dec, 8:40pm')).toBeTruthy();
    expect(container.textContent?.toLowerCase()).not.toContain('today');
  });

  it('shows one more than four days old as stopped, as Updates does, not as the latest', () => {
    const { container } = render(<SimpleEveningBriefing read={{ status: 'stored', briefing: CARD }} nowMs={Date.parse('2026-12-24T01:00:00Z')} />);
    expect(container.textContent).toContain('None since Thu 17 Dec');
    expect(container.textContent).not.toContain('Chip maker wins a large order');
  });

  it('gives the hour alone on the hour, crosses midnight in Sydney, and says nothing for a stamp it cannot read', () => {
    expect(briefingStamp('2026-12-14T09:00:00Z')).toBe('Mon 14 Dec, 8pm');
    // 1:05pm UTC on Monday is 12:05am on Tuesday in Sydney.
    expect(briefingStamp('2026-12-14T13:05:00Z')).toBe('Tue 15 Dec, 12:05am');
    expect(briefingStamp(null)).toBe('');
    expect(briefingStamp('not a date')).toBe('');
  });

  it('titles an item with its news and names the company once, without its exchange', () => {
    const item = { headline: 'Nebius Group (Nasdaq: NBIS)', lead: 'Nebius signed a five-year supply deal.', ticker: 'NBIS', theme: 'agi-infrastructure', desk: 'news', sources: [] };
    const plain = { ...item, headline: 'Cloud spending rises again', lead: '', ticker: '' };
    const briefing = { date: '2026-12-14', generatedAt: null, items: [item, plain, plain] } as unknown as Briefing;
    const { items, count } = briefingCard(briefing);
    expect(count).toBe(3);
    expect(items.map(({ headline, company, ticker }) => [headline, company, ticker])).toEqual([
      ['Nebius signed a five-year supply deal.', 'Nebius Group', 'NBIS'],
      ['Cloud spending rises again', '', ''],
    ]);
  });

  it('puts the company in front of news that starts mid-sentence, and leaves a small letter that is the name', () => {
    const item = { ticker: '', theme: 'semiconductors', desk: 'news', sources: [] };
    const items = briefingCard({
      date: '2026-12-19',
      generatedAt: null,
      items: [
        { ...item, headline: 'Micron', lead: 'breaks ground on a $100 billion plant' },
        { ...item, headline: 'xAI', lead: 'xAI raises $10 billion' },
      ],
    } as unknown as Briefing).items;
    expect(items.map(({ headline, company }) => [headline, company])).toEqual([
      ['Micron breaks ground on a $100 billion plant', ''],
      ['xAI raises $10 billion', 'xAI'],
    ]);
  });
});
