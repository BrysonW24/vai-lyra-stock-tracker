// @vitest-environment jsdom
/** Row 547: the Solo read says when it was worked out in the reader's day, never "UTC". */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatReadAt, ReadAt } from '@/components/updates/ReadAt';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const AT = '2026-12-10T13:27:00Z';

describe('ReadAt', () => {
  it('the same instant lands on different days in different zones', () => {
    expect(formatReadAt(AT, 'Australia/Sydney')).toMatch(/^11 Dec/);
    expect(formatReadAt(AT, 'America/New_York')).toMatch(/^10 Dec/);
  });
  it('first paint is Sydney and carries no UTC word', () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'Australia/Sydney' } as Intl.ResolvedDateTimeFormatOptions);
    const { container } = render(<ReadAt iso={AT} />);
    expect(container.textContent).not.toMatch(/UTC/);
    expect(container.textContent).toMatch(/Dec/);
  });
  it('a bad instant prints nothing rather than "Invalid Date"', () => {
    expect(formatReadAt('not a date', 'Australia/Sydney')).toBe('');
  });
});
