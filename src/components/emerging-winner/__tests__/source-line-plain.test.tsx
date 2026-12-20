// @vitest-environment jsdom
/**
 * Walk of live 0.545.0 (20 Dec): the source line on /emerging-winners read "Emerging Winner model
 * emerging-winner-engine-v1-shadow-live, run ...", an internal id. It now says what the render says,
 * "Emerging Winner model, test run 2 Dec · How it works", and the sample says it is sample output.
 */
import { cleanup, render, screen } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean }) => <a href={href} {...rest}>{children}</a>,
}));

import { EmergingWinnerView } from '@/components/emerging-winner/EmergingWinnerView';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';
import { runDay } from '@/lib/emerging-winner/run-time';

afterEach(cleanup);

const ENGINE_ID = 'emerging-winner-engine-v1-shadow-live';
/** The source line: the paragraph that holds the How it works link. */
const sourceLine = () => {
  const link = screen.getByRole('link', { name: 'How it works' });
  return { words: (link.parentElement?.textContent ?? '').replace(/\s+/g, ' ').trim(), href: link.getAttribute('href') };
};

describe('the Emerging Winners source line', () => {
  it('names the test run by its Sydney day, never the engine id', () => {
    // 8pm UTC on 1 Dec is 7am on 2 Dec in Sydney.
    const { container } = render(<EmergingWinnerView queue={{ ...DEMO_QUEUE, demo: false, generated_at: '2026-12-01T20:00:00Z', engine_version: ENGINE_ID }} />);
    expect(sourceLine()).toEqual({ words: 'Emerging Winner model, test run 2 Dec · How it works', href: '/models' });
    expect(container.textContent).not.toContain(ENGINE_ID);
  });

  it('says a sample is sample output', () => {
    render(<EmergingWinnerView queue={{ ...DEMO_QUEUE, engine_version: ENGINE_ID }} />);
    expect(sourceLine().words).toBe('Emerging Winner model, sample output · How it works');
  });

  it('leaves the day out when the run has no time', () => {
    render(<EmergingWinnerView queue={{ ...DEMO_QUEUE, demo: false, generated_at: null, engine_version: ENGINE_ID }} />);
    expect(sourceLine().words).toBe('Emerging Winner model, test run · How it works');
  });
});

describe('runDay', () => {
  it('writes the Sydney day short, with Sep not Sept', () => {
    expect(runDay('2026-12-01T20:00:00Z')).toBe('2 Dec');
    expect(runDay('2026-12-01T12:59:00Z')).toBe('1 Dec');
    expect(runDay('2026-09-14T03:00:00Z')).toBe('14 Sep');
  });
});
