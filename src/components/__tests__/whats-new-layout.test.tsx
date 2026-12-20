// @vitest-environment jsdom
/**
 * /whats-new on learn-whats-new.html: back and the title, three chips (Updates, Ideas, Scout), then one
 * card of releases, each a row with its title, version and date that opens on its notes, then "Show
 * older". The tagline and the version pill in the header are gone (the newest row carries the version).
 * Nothing a person could do before has gone: the three lists, the notes, the older releases and the
 * search, which is one tap deeper, behind Show older (20 Dec).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { WhatsNewClient } from '@/components/WhatsNewClient';
import { shortDate } from '@/components/ProductUpdatesTimeline';
import { APP_VERSION, RELEASES } from '@/lib/version';
import { readerReleases } from '@/lib/release-reader';

const READER = readerReleases(RELEASES);

let query = '';
vi.mock('next/navigation', () => ({
  usePathname: () => '/whats-new',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(query),
}));
vi.mock('@/components/community/IdeasBoard', () => ({ IdeasBoard: () => <p>Ideas board</p> }));
vi.mock('@/components/community/ScoutFeed', () => ({ ScoutFeed: () => <p>Scout feed</p> }));
vi.mock('@/components/community/ScoutProposals', () => ({ ScoutProposals: () => <p>Scout proposals</p> }));

afterEach(() => {
  cleanup();
  query = '';
});

describe("What's New", () => {
  it('opens on the title, the three chips and the releases, without the old tagline or version pill', () => {
    render(<WhatsNewClient />);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(["What's New"]);
    const chips = within(screen.getByRole('group', { name: 'Show' })).getAllByRole('button');
    expect(chips.map((c) => c.textContent)).toEqual(['Updates', 'Ideas', 'Scout']);
    expect(chips.map((c) => c.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    chips.forEach((c) => expect(c.className).toContain('min-h-11'));
    expect(screen.queryByText(/Everything that shipped/)).toBeNull();
    // The version shows once: on the newest release's row, as the render writes it, with no "v".
    expect(screen.getAllByText(new RegExp(`^${APP_VERSION.replace(/\./g, '\\.')} · `))).toHaveLength(1);
    expect(document.body.textContent).not.toContain(`v${APP_VERSION}`);
    // Back, as drawn: to Learn, where What's New lives.
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/education');
  });

  it('shows each release as a title with its version and date, the newest marked Current', () => {
    render(<WhatsNewClient />);
    const first = screen.getByRole('region', { name: 'Releases' }).querySelector('ol > li') as HTMLElement;
    expect(within(first).getByText(RELEASES[0]!.title)).toBeTruthy();
    expect(within(first).getByText('Current')).toBeTruthy();
    expect(first.textContent).toContain(`${RELEASES[0]!.version} · `);
    expect(first.textContent).not.toContain(`v${RELEASES[0]!.version}`);
    expect(first.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    // The row is the render's: 52px, the title 16px; a tap on it opens the notes.
    const summary = first.querySelector('summary')!;
    expect(summary.className).toContain('min-h-[52px]');
    expect(within(summary).getByText(RELEASES[0]!.title).className).toContain('text-[16px]');
    expect(screen.queryByText(/^Details/)).toBeNull();
    const count = screen.getByText(`${RELEASES.length} updates so far.`);
    expect(count.className).toContain('text-center');
  });

  it('shows five releases, then Show older with how many more; older ones come 25 at a time with their search', () => {
    render(<WhatsNewClient />);
    const card = screen.getByRole('region', { name: 'Releases' });
    expect(card.querySelectorAll('ol > li')).toHaveLength(5);
    // The search is one tap deeper: not on the first screen.
    expect(screen.queryByLabelText('Search older updates')).toBeNull();
    const older = screen.getByRole('button', { name: `Show older ${READER.length - 5} more` });
    expect(older.className).toContain('min-h-[52px]');
    fireEvent.click(older);
    expect(card.querySelectorAll('ol > li')).toHaveLength(5 + Math.min(25, READER.length - 5));
    expect(within(screen.getByRole('list', { name: 'Older releases' })).getByText(READER[5]!.title)).toBeTruthy();
    expect(screen.getByRole('button', { name: `Show older ${READER.length - 30} more` })).toBeTruthy();
    // The search looks through every older release, not only the ones showing.
    const oldest = READER[READER.length - 1]!;
    fireEvent.change(screen.getByLabelText('Search older updates'), { target: { value: oldest.title } });
    expect(within(screen.getByRole('list', { name: 'Older releases' })).getByText(oldest.title)).toBeTruthy();
    expect(screen.getByText(/\d+ found/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search older updates'), { target: { value: 'zzqqxx no such words' } });
    expect(screen.getByText(/No older updates match/)).toBeTruthy();
    // The newest five stay above whatever is searched.
    expect(card.querySelectorAll('ol > li')).toHaveLength(5);
  });

  it('keeps the search, the Ideas and Scout lists and their deep links', () => {
    query = 'tab=scout';
    render(<WhatsNewClient />);
    expect(screen.getByRole('button', { name: 'Scout' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Scout proposals')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ideas' }));
    expect(screen.getByText('Ideas board')).toBeTruthy();
    expect(screen.getByText('Features readers want Lyra to build.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Updates' }));
    fireEvent.click(screen.getByRole('button', { name: /^Show older/ }));
    expect(screen.getByLabelText('Search older updates')).toBeTruthy();
  });
});

describe('release dates across New Year', () => {
  it('gives a release from an earlier year than the newest its year, and this year\'s none', () => {
    // Newest release in 2027: a December 2026 release says so, a January 2027 one does not.
    const releases = ['2027-01-04', '2026-12-17', '2026-12-13'];
    expect(releases.map((date) => shortDate(date, 2027))).toEqual(['4 Jan', '17 Dec 2026', '13 Dec 2026']);
    // All in one year: no year anywhere.
    expect(['2026-12-17', '2026-11-02'].map((date) => shortDate(date, 2026))).toEqual(['17 Dec', '2 Nov']);
  });

  it('shows a date that is not a plain date as it is', () => {
    expect(shortDate('Dec 2026', 2026)).toBe('Dec 2026');
  });

  it('opens the newest release on its notes and leaves the rest folded', () => {
    render(<WhatsNewClient />);
    const folds = Array.from(screen.getByRole('region', { name: 'Releases' }).querySelectorAll('[data-release-details]')) as HTMLDetailsElement[];
    expect(folds[0]!.open).toBe(true);
    expect(folds.slice(1).every((fold) => !fold.open)).toBe(true);
    // The row is the summary; the notes are one line each under it, as plain 16px lines.
    expect(folds[0]!.querySelector('summary')!.textContent).toContain(READER[0]!.title);
    const notes = Array.from(folds[0]!.querySelectorAll(':scope > div > p')).map((p) => p.textContent);
    expect(notes).toEqual(READER[0]!.highlights);
  });
});
