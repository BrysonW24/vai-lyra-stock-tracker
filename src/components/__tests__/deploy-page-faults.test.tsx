// @vitest-environment jsdom
/**
 * The after-deploy check opens pages on the live site and fails on Lyra's own error screens, which it knows by their
 * titles (scripts/lib/page-faults.mjs). Here the app draws each screen and the check's own rule reads it, so a title
 * that is reworded cannot quietly stop being looked for.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/nope' }));
vi.mock('@/lib/use-universe-search', () => ({ useUniverseSearch: () => [] }));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

import ErrorBoundary from '@/app/error';
import GlobalError from '@/app/global-error';
import NotFound from '@/app/not-found';
import { BOUNDARY_LOG, pageFault } from '../../../scripts/lib/page-faults.mjs';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const seen = () => pageFault({ status: 200, text: document.body.textContent ?? '' });
const fault = () => Object.assign(new Error('a made-up fault'), { digest: '4242' });
/** A page file that went away in a deploy, as the browser reports it. */
const gone = () => Object.assign(new Error('Loading chunk 12 failed.'), { name: 'ChunkLoadError' });

describe("the after-deploy check knows each of Lyra's error screens", () => {
  it('the route error boundary, by its title and by what it logs', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ErrorBoundary error={fault()} reset={() => {}} />);
    expect(seen()).toBe('the page drew its error boundary');
    const lines = logged.mock.calls.map((call) => String(call[0]));
    expect(pageFault({ status: 200, text: 'Home. Ones to watch today, and what is coming up this week.', logged: lines })).toBe('the page drew its error boundary, then went on');
    expect(lines.some((line) => line.includes(BOUNDARY_LOG))).toBe(true);
  });

  it('the page that does not exist', () => {
    render(<NotFound />);
    expect(seen()).toBe('the page was not found');
  });

  it('the screen for files that went away in a deploy', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ErrorBoundary error={gone()} reset={() => {}} />);
    expect(seen()).toBe('the page could not load its own files');
  });

  // Last: this screen is the whole document, so it takes the place of the test's own page.
  it('the screen for the whole app', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<GlobalError error={fault()} reset={() => {}} />, { container: document.documentElement });
    expect(seen()).toBe('the whole app drew its error screen');
  });
});
