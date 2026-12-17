// @vitest-environment jsdom
/**
 * The walk of /welcome measured one tap under 44px: the version pill in the footer (28px), which
 * links to What's New. The link is now 44px tall; the pill inside keeps its small look.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { VersionBadge } from '@/components/VersionBadge';
import { APP_VERSION } from '@/lib/version';

afterEach(cleanup);

describe('the version link on the front door', () => {
  it('is a 44px tap to What\'s New that still reads as the version', () => {
    render(<VersionBadge variant="light" showDate />);
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/whats-new');
    expect(Array.from(link.classList)).toContain('min-h-11');
    expect(link.textContent).toContain(`v${APP_VERSION}`);
  });
});
