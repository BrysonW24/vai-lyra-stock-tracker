// @vitest-environment jsdom
/** Phone standard v1, shared pieces (sections 5, 7, 8): they hold the rules the old per-screen copies broke. */
import { cleanup, render, screen } from '@testing-library/react';
import { Inbox } from 'lucide-react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataLabel, strongestLabel } from '../DataLabel';
import { EmptyState } from '../EmptyState';
import { ListRow } from '../ListRow';
import { StatTile, StatTileGrid } from '../StatTile';

vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

describe('DataLabel', () => {
  it('is one line: chip plus phrase, never wrapping', () => {
    render(<DataLabel kind="example" />);
    const note = screen.getByRole('note');
    expect(note.className).toContain('whitespace-nowrap');
    expect(note.textContent).toBe('ExampleMade-up figures');
  });

  it('shows the strongest of several labels: Example, then Sample, then Stale', () => {
    expect(strongestLabel(['stale', 'sample'])).toBe('sample');
    expect(strongestLabel([false, 'stale', 'example'])).toBe('example');
    expect(strongestLabel([null, undefined, false])).toBeNull();
  });
});

describe('StatTile', () => {
  it('is two across on a phone, with a nowrap eyebrow and a mono figure', () => {
    const { container } = render(
      <StatTileGrid>
        <StatTile eyebrow="Signal radar" value="8" sub="Active setups" />
        <StatTile eyebrow="Exposure" value="$94K" tone="positive" />
      </StatTileGrid>,
    );
    expect(container.firstElementChild?.className).toMatch(/(^|\s)grid-cols-2(\s|$)/);
    expect(container.firstElementChild?.className).not.toMatch(/(^|\s)grid-cols-[3-9]/);
    expect(screen.getByText('Signal radar').className).toContain('whitespace-nowrap');
    expect(screen.getByText('$94K').className).toContain('font-mono');
  });
});

describe('EmptyState', () => {
  it('says what is missing, offers one primary action at 44px, and a learn-more link', () => {
    render(<EmptyState icon={Inbox} message="Add a name and Lyra scores it hourly." action={{ label: 'Add a name', href: '/watchlist' }} learnMore={{ label: 'How scoring works', href: '/education' }} />);
    const primary = screen.getByRole('link', { name: 'Add a name' });
    expect(primary.className).toContain('min-h-11');
    expect(screen.getByRole('link', { name: 'How scoring works' })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});

describe('ListRow', () => {
  it('makes the whole row a 44px link, truncating long support text', () => {
    render(
      <ul>
        <ListRow href="/tickers/NVDA" title="NVDA" support="NVIDIA, a very long supporting line" trailing="+3.82%" />
      </ul>,
    );
    const row = screen.getByRole('link');
    expect(row.className).toContain('min-h-11');
    expect(screen.getByText(/very long supporting line/).className).toContain('truncate');
    expect(screen.getByText('+3.82%').className).toContain('font-mono');
  });
});

describe('loading (phone standard 3a)', () => {
  it('a loading stat tile shows a skeleton and never its value', () => {
    const { container } = render(<StatTile eyebrow="Capital" value="$0.00" sub="Ahead of pace" loading />);
    expect(container.querySelector('[data-skeleton]')).toBeTruthy();
    expect(container.textContent).not.toContain('$0.00');
    expect(container.textContent).not.toContain('Ahead of pace');
    expect(screen.getByText('Loading')).toBeTruthy();
  });

  it('a loading list row shows skeletons and never its title or figures', () => {
    const { container } = render(
      <ul>
        <ListRow title="No holdings yet" trailing="0 of 3" loading />
      </ul>,
    );
    expect(container.querySelectorAll('[data-skeleton]').length).toBeGreaterThan(0);
    expect(container.textContent).not.toContain('No holdings yet');
    expect(container.textContent).not.toContain('0 of 3');
  });
});
