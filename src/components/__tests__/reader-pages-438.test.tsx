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
import { RELEASES } from '@/lib/version';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

beforeEach(() => installMemoryStorage());
afterEach(cleanup);

describe("What's new (V4-077)", () => {
  it('shows each release title in the open and its notes folded under it', () => {
    const { container } = render(<ProductUpdatesTimeline />);
    const first = container.querySelector('ol > li') as HTMLElement;
    expect(within(first).getByText(RELEASES[0]!.title)).toBeTruthy();
    const details = first.querySelector('[data-release-details]') as HTMLDetailsElement;
    // learn-whats-new.html: the newest opens on its notes; every other release starts folded.
    expect(details.open).toBe(true);
    const others = Array.from(container.querySelectorAll('ol > li [data-release-details]')).slice(1) as HTMLDetailsElement[];
    expect(others.length).toBeGreaterThan(0);
    others.forEach((other) => expect(other.open).toBe(false));
    // Since the render's rows (20 Dec) the row itself opens: the title is on the row, which shows
    // while folded, and the notes are under it, not on the row.
    const row = details.querySelector('summary') as HTMLElement;
    expect(row.textContent).toContain(RELEASES[0]!.title);
    const notes = details.querySelector(':scope > div') as HTMLElement;
    expect(notes.textContent).not.toContain(RELEASES[0]!.title);
    expect(notes.querySelectorAll('p').length).toBe(RELEASES[0]!.highlights.length);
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
