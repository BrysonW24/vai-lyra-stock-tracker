// @vitest-environment jsdom
/**
 * Row 438 (audit V4-076, V4-077): pages written for the builder, read again for the reader.
 * What's new leads each release with its plain title and folds the engineering notes under
 * "Details"; the activity page says it is part of the reader's account and links back to it.
 * (V4-075, the /settings list, is #446's: it owns SettingsPanel.)
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProductUpdatesTimeline } from '@/components/ProductUpdatesTimeline';
import { UsageDashboard } from '@/components/UsageDashboard';
import { readerReleases } from '@/lib/release-reader';
import { RELEASES } from '@/lib/version';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

const READER = readerReleases(RELEASES);

beforeEach(() => installMemoryStorage());
afterEach(cleanup);

describe("What's new (V4-077)", () => {
  it('shows each release title in the open and its notes folded under it', () => {
    const { container } = render(<ProductUpdatesTimeline />);
    // learn-whats-new-v3.html: the newest is a card of its own, open on its notes; every other release starts folded.
    const newest = screen.getByRole('region', { name: 'Newest update' });
    expect(within(newest).getByRole('heading', { level: 2 }).textContent).toBe(READER[0]!.title);
    expect(newest.querySelectorAll('p').length).toBe(READER[0]!.highlights.length);
    const folds = Array.from(container.querySelectorAll('ol > li [data-release-details]')) as HTMLDetailsElement[];
    expect(folds.length).toBeGreaterThan(0);
    folds.forEach((fold) => expect(fold.open).toBe(false));
    const details = folds[0]!;
    const release = READER.slice(1).find((each) => each.highlights.length > 0)!;
    // Since the render's rows (20 Dec) the row itself opens: the title is on the row, which shows
    // while folded, and the notes are under it, not on the row.
    const row = details.querySelector('summary') as HTMLElement;
    expect(row.textContent).toContain(release.title);
    const notes = details.querySelector(':scope > div') as HTMLElement;
    expect(notes.textContent).not.toContain(release.title);
    expect(notes.querySelectorAll('p').length).toBe(release.highlights.length);
  });
});

describe('Your activity (V4-076)', () => {
  it('sits under Account, with a link back to it', () => {
    render(<UsageDashboard />);
    // The breadcrumb became the kit's back arrow (account-usage.html, 17 Dec); it still goes to Account.
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/account');
    expect(screen.getByRole('heading', { level: 1, name: 'Your activity' })).toBeTruthy();
  });
});
