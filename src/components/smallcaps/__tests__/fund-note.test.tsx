// @vitest-environment jsdom
/** When fund filings could not be read, the Small companies list says so in one line, as the name page does. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

import { SmallCapsList } from '@/components/smallcaps/SmallCapsList';

afterEach(cleanup);

describe('Small companies fund note', () => {
  it('shows the line only when the filings could not be read', () => {
    const rows = [{ symbol: 'AAA', name: 'Triple A', theme: 't', score: 60, sub: 'Power', several: false }];
    render(<SmallCapsList rows={rows} themes={[{ slug: 't', label: 'T' }]} fundNote="Fund filings could not be read just now" />);
    expect(screen.getByText('Fund filings could not be read just now')).toBeTruthy();
    cleanup();
    render(<SmallCapsList rows={rows} themes={[{ slug: 't', label: 'T' }]} />);
    expect(screen.queryByText(/Fund filings/)).toBeNull();
  });
});
