// @vitest-environment jsdom
/**
 * Updates when the published read cannot be loaded (updates.html revision 3, "The read did not load"):
 * the last good read stays, dated, under a red notice. With none kept the page says the load failed,
 * never that no read has been published.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({ loadLatestRead: vi.fn(), loadFacts: vi.fn() }));
vi.mock('@/lib/updates/store', () => store);
vi.mock('@/lib/updates/session-view', () => ({ sessionView: (facts: { session: string }) => ({ drawnFrom: facts.session }) }));

import { MarketReadView } from '@/components/updates/MarketReadView';
import { forgetLastReadForTests, latestReadForPage } from '@/lib/updates/last-read';
import type { PublishedRead } from '@/lib/updates/store';

const friday: PublishedRead = {
  kind: 'market_read', session: '2026-12-11', factsHash: 'fri', publishedAt: '2026-12-11T22:10:00Z',
  figures: [{ title: 'The session', lines: ['41 closed higher, 20 lower, 3 flat.'] }], prose: null, proseNote: null, writer: null,
};
const down = new Error('upstash 503');
/** 10:03pm on Sunday 13 Dec in Sydney. */
const SUNDAY = new Date('2026-12-13T11:03:00Z');
/** Tue 15 Dec, 8am Sydney: Monday's session has closed in New York. */
const TUESDAY = new Date('2026-12-14T21:00:00Z');
const words = (element: HTMLElement) => element.textContent?.replace(/\u00a0/g, ' ');

beforeEach(() => {
  forgetLastReadForTests();
  store.loadLatestRead.mockReset().mockResolvedValue(friday);
  store.loadFacts.mockReset().mockResolvedValue({ session: '2026-12-11', hash: 'fri', computedAt: '2026-12-11T21:40:00Z' });
});
afterEach(cleanup);

describe('the last good read', () => {
  it('is kept with its own figures and the time it was loaded, and given back when the store does not answer', async () => {
    const good = await latestReadForPage(SUNDAY);
    expect(good.failed).toBeUndefined();
    store.loadLatestRead.mockRejectedValue(down);
    const later = await latestReadForPage(TUESDAY);
    expect(later).toEqual({ ...good, failed: { lastGoodAt: SUNDAY.toISOString() } });
    expect(later.figures).toEqual({ view: { drawnFrom: '2026-12-11' }, computedAt: '2026-12-11T21:40:00Z' });
  });

  it('is replaced by the next read that loads', async () => {
    await latestReadForPage(SUNDAY);
    store.loadLatestRead.mockResolvedValue({ ...friday, session: '2026-12-14', factsHash: 'mon' });
    await latestReadForPage(TUESDAY);
    store.loadLatestRead.mockRejectedValue(down);
    const later = await latestReadForPage(TUESDAY);
    expect(later.read?.session).toBe('2026-12-14');
    // Friday's facts answered for Monday's read: another read's figures are never put under its words.
    expect(later.figures).toBeNull();
  });

  it('is not used when the store answers that nothing is published', async () => {
    await latestReadForPage(SUNDAY);
    store.loadLatestRead.mockResolvedValue(null);
    expect(await latestReadForPage(TUESDAY)).toEqual({ read: null, figures: null });
  });

  it('is null on a server that has loaded none', async () => {
    store.loadLatestRead.mockRejectedValue(down);
    expect(await latestReadForPage(TUESDAY)).toEqual({ read: null, figures: null, failed: { lastGoodAt: null } });
  });
});

describe('the last saved read, from the database', () => {
  it('is shown, marked as saved, when the store does not answer and this server has loaded none', async () => {
    store.loadLatestRead.mockRejectedValue(down);
    const saved = vi.fn().mockResolvedValue(friday);
    // The figures drawn from the facts live in the store that failed, so the copy carries only its own blocks.
    expect(await latestReadForPage(TUESDAY, saved)).toEqual({ read: friday, figures: null, failed: { lastGoodAt: null, saved: true } });
  });

  it('is never asked for while the store answers', async () => {
    const saved = vi.fn().mockResolvedValue({ ...friday, session: '2026-12-10' });
    await latestReadForPage(SUNDAY, saved);
    store.loadLatestRead.mockResolvedValue(null);
    await latestReadForPage(SUNDAY, saved);
    store.loadLatestRead.mockResolvedValue(friday);
    await latestReadForPage(SUNDAY, saved);
    expect(saved).not.toHaveBeenCalled();
  });

  it('leaves the page saying the load failed when there is no copy or it cannot be read', async () => {
    store.loadLatestRead.mockRejectedValue(down);
    const none = { read: null, figures: null, failed: { lastGoodAt: null } };
    expect(await latestReadForPage(TUESDAY, async () => null)).toEqual(none);
    expect(await latestReadForPage(TUESDAY, async () => { throw new Error('database away'); })).toEqual(none);
  });

  it('is drawn with its date and one line saying it is the last saved read', () => {
    render(<MarketReadView read={friday} failed={{ lastGoodAt: null, saved: true }} available now={TUESDAY} />);
    expect(words(screen.getByRole('alert'))).toBe('Lyra could not check for a newer read. This is the last saved read, from Fri 11 Dec.');
    expect(screen.getByText('41 closed higher, 20 lower, 3 flat.')).toBeTruthy();
    expect(document.body.textContent).not.toContain('could not be loaded');
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('the newer of the read this server holds and the database copy', () => {
  const monday: PublishedRead = { ...friday, session: '2026-12-14', factsHash: 'mon', publishedAt: '2026-12-14T22:10:00Z' };
  const minutesOn = (minutes: number) => new Date(TUESDAY.getTime() + minutes * 60_000);
  const heldThenDown = async () => {
    await latestReadForPage(SUNDAY, async () => null);
    store.loadLatestRead.mockRejectedValue(down);
  };

  it('shows the copy, marked as saved, when it is from a later session than the read held', async () => {
    await heldThenDown();
    expect(await latestReadForPage(TUESDAY, async () => monday)).toEqual({ read: monday, figures: null, failed: { lastGoodAt: null, saved: true } });
  });

  it('shows the copy when it is the same session written again later', async () => {
    await heldThenDown();
    const again: PublishedRead = { ...friday, factsHash: 'fri-final', updatedAt: '2026-12-12T02:00:00Z' };
    expect((await latestReadForPage(TUESDAY, async () => again)).read).toBe(again);
  });

  it('keeps the read held, with its figures, when the copy is older or the same, or there is none', async () => {
    await heldThenDown();
    const held = { read: friday, figures: { view: { drawnFrom: '2026-12-11' }, computedAt: '2026-12-11T21:40:00Z' }, failed: { lastGoodAt: SUNDAY.toISOString() } };
    expect(await latestReadForPage(TUESDAY, async () => ({ ...friday, session: '2026-12-10' }))).toEqual(held);
    expect(await latestReadForPage(minutesOn(1), async () => friday)).toEqual(held);
    expect(await latestReadForPage(minutesOn(2), async () => null)).toEqual(held);
    expect(await latestReadForPage(minutesOn(3), async () => { throw new Error('database away'); })).toEqual(held);
  });

  it('keeps showing the copy when a later ask brings nothing or fails', async () => {
    await heldThenDown();
    const shown = { read: monday, figures: null, failed: { lastGoodAt: null, saved: true } };
    expect(await latestReadForPage(TUESDAY, async () => monday)).toEqual(shown);
    const nothing = vi.fn().mockResolvedValue(null);
    expect(await latestReadForPage(minutesOn(1), nothing)).toEqual(shown);
    const fails = vi.fn().mockRejectedValue(new Error('database away'));
    expect(await latestReadForPage(minutesOn(2), fails)).toEqual(shown);
    // Each of those was a real ask, and each still counts its minute.
    expect(nothing).toHaveBeenCalledTimes(1);
    expect(fails).toHaveBeenCalledTimes(1);
    await latestReadForPage(new Date(minutesOn(2).getTime() + 30_000), fails);
    expect(fails).toHaveBeenCalledTimes(1);
  });

  it('asks the database at most once a minute, and starts again once the store has answered', async () => {
    await heldThenDown();
    const saved = vi.fn().mockResolvedValue(monday);
    await latestReadForPage(TUESDAY, saved);
    expect((await latestReadForPage(new Date(TUESDAY.getTime() + 59_000), saved)).read).toBe(monday);
    expect(saved).toHaveBeenCalledTimes(1);
    await latestReadForPage(minutesOn(1), saved);
    expect(saved).toHaveBeenCalledTimes(2);
    store.loadLatestRead.mockResolvedValue(friday);
    await latestReadForPage(minutesOn(1), saved);
    store.loadLatestRead.mockRejectedValue(down);
    await latestReadForPage(minutesOn(1), saved);
    expect(saved).toHaveBeenCalledTimes(3);
  });
});

describe('the notice when the read did not load', () => {
  it('keeps the last good figures and says when they were read, in red', () => {
    render(<MarketReadView read={friday} failed={{ lastGoodAt: SUNDAY.toISOString() }} available now={TUESDAY} />);
    const notice = screen.getByRole('alert');
    expect(words(notice)).toMatch(/^Today's read is unavailable right now\. The figures below are still Friday's\. Last good read .+ time$/);
    // The words are in the reader's own zone, so the moment itself is what is checked.
    expect(notice.querySelector('time')!.getAttribute('datetime')).toBe(SUNDAY.toISOString());
    expect(screen.getByText('41 closed higher, 20 lower, 3 flat.')).toBeTruthy();
    // One notice: the amber "No checked read" line would say the same thing twice.
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('never says nothing was published when the load failed and none is kept', () => {
    render(<MarketReadView read={null} failed={{ lastGoodAt: null }} available now={TUESDAY} />);
    expect(words(screen.getByRole('alert'))).toBe("Today's read is unavailable right now. The last published read could not be loaded.");
    expect(document.body.textContent).not.toContain('No read has been published');
    expect(document.body.textContent).not.toContain('Last good read');
  });

  it('still says nothing is published when the store says so', () => {
    render(<MarketReadView read={null} available now={TUESDAY} />);
    expect(words(screen.getByRole('alert'))).toContain('No read has been published yet.');
  });
});
