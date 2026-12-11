import type { Release } from '@/lib/version';

/**
 * What /whats-new shows a reader (row 438). RELEASES carries the builder's notes too (train names, audit
 * row numbers, PR numbers, CI items); those stay in CHANGELOG.md. A reader sees only lines that say what
 * changed for them, in plain words.
 */
const INTERNAL = /\b(rows? \d+|trains? \d+|CI\b|PRs?\b|V4-\d+)|#\d{2,}|merge-conflict|conflict markers|version-guard|pre-push/i;

/** True when the line is builder language and must stay out of what a reader sees. */
export function isInternalLine(text: string): boolean {
  return INTERNAL.test(text);
}

/** The title as a reader sees it: "Train 43: self-hosted logos" becomes "Self-hosted logos". */
function readerTitle(release: Release): string {
  const stripped = release.title.replace(/^\s*train\s+\d+[a-z]?\s*[:-]\s*/i, '');
  const title = stripped.charAt(0).toUpperCase() + stripped.slice(1);
  return isInternalLine(title) ? 'Improvements and fixes' : title;
}

export interface ReaderRelease {
  version: string;
  date: string;
  title: string;
  highlights: string[];
}

/** One release as /whats-new shows it. */
export function readerRelease(release: Release): ReaderRelease {
  return {
    version: release.version,
    date: release.date,
    title: readerTitle(release),
    highlights: release.highlights.filter((h) => !isInternalLine(h)),
  };
}

export function readerReleases(releases: Release[]): ReaderRelease[] {
  return releases.map(readerRelease);
}
