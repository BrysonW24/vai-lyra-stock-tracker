// @vitest-environment jsdom
/** Phone standard v1.2, shared pieces (sections 3, 3a, 3b, 5, 6, 7, 8): they hold the rules callers broke. */
import { cleanup, render, screen } from '@testing-library/react';
import { Inbox } from 'lucide-react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataLabel, strongestLabel } from '../DataLabel';
import { EmptyState } from '../EmptyState';
import { formatFigure } from '../Figure';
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
  it('is chip plus short phrase', () => {
    render(<DataLabel kind="example" />);
    expect(screen.getByRole('note').textContent).toBe('ExampleMade-up figures');
  });

  it('shows the strongest of several labels: Example, then Sample, then Stale', () => {
    expect(strongestLabel(['stale', 'sample'])).toBe('sample');
    expect(strongestLabel([false, 'stale', 'example'])).toBe('example');
    expect(strongestLabel([null, undefined, false])).toBeNull();
  });

  it('stale says how old from a timestamp, and a long phrase wraps instead of ending in an ellipsis', () => {
    const threeHoursAgo = new Date(Date.now() - 3 * 3_600_000).toISOString();
    render(<DataLabel kind="stale" updatedAt={threeHoursAgo} />);
    expect(screen.getByRole('note').textContent).toBe('StaleUpdated 3 hours ago');
    cleanup();
    render(<DataLabel kind="sample" phrase="Demo data until you connect an account, then your own holdings" />);
    const phrase = screen.getByText(/Demo data until/);
    expect(phrase.className).not.toMatch(/truncate|whitespace-nowrap|text-ellipsis/);
  });
});

describe('StatTile figures are never cut', () => {
  it('a seven-figure and a negative money figure keep every digit, with no truncate class', () => {
    const { container } = render(
      <StatTileGrid>
        <StatTile eyebrow="Capital" figure={{ kind: 'currency', value: 1234567.89, currency: 'AUD' }} missing="Not priced yet" />
        <StatTile eyebrow="Day change" figure={{ kind: 'currency', value: -12345.6, currency: 'USD' }} missing="Not priced yet" />
      </StatTileGrid>,
    );
    const figures = [...container.querySelectorAll('[data-figure="value"]')];
    expect(figures.map((f) => f.textContent?.replace(/\s/g, ''))).toEqual(['A$1,234,567.89', '-$12,345.60']);
    for (const f of figures) {
      expect(f.className).not.toMatch(/truncate|text-ellipsis|overflow-hidden/);
      expect(f.className).toContain('[overflow-wrap:anywhere]');
      expect(f.textContent).not.toContain('…');
    }
    // 14 characters steps down from text-xl so it fits a 320px tile.
    expect(figures[0].className).toContain('text-sm');
  });

  it('is two across with a nowrap eyebrow and a mono figure', () => {
    const { container } = render(
      <StatTileGrid>
        <StatTile eyebrow="Signal radar" figure={{ kind: 'count', value: 8 }} missing="None yet" sub="Active setups" />
        <StatTile eyebrow="Exposure" figure={{ kind: 'currency', value: 94000, currency: 'USD', compact: true }} missing="Not priced yet" />
      </StatTileGrid>,
    );
    expect(container.firstElementChild?.className).toMatch(/(^|\s)grid-cols-2(\s|$)/);
    expect(screen.getByText('Signal radar').className).toContain('whitespace-nowrap');
    expect(container.querySelector('[data-figure="value"]')?.className).toContain('font-mono');
  });

  it('a compact figure keeps the full figure as its accessible name', () => {
    const { container } = render(<StatTile eyebrow="Exposure" figure={{ kind: 'currency', value: 1234567, currency: 'USD', compact: true }} missing="x" />);
    const figure = container.querySelector('[data-figure="value"]');
    expect(figure?.getAttribute('title')).toBe('$1,234,567.00');
    expect(figure?.querySelector('.sr-only')?.textContent).toBe('$1,234,567.00');
  });
});

describe('figures are formatted and marked by the piece, not the caller', () => {
  it('a missing value is a dash plus the reason, never 0', () => {
    render(<StatTile eyebrow="Capital" figure={{ kind: 'currency', value: null, currency: 'USD' }} missing="Not priced yet" />);
    expect(screen.getByText('Not priced yet')).toBeTruthy();
    expect(screen.queryByText(/\$0/)).toBeNull();
    expect(formatFigure({ kind: 'percent', value: Number.NaN }).missing).toBe(true);
  });

  it('a change carries sign, arrow and an up or down word, so colour is never the only signal', () => {
    const { container } = render(<StatTile eyebrow="Day" figure={{ kind: 'percent', value: -1.4 }} missing="x" />);
    const figure = container.querySelector('[data-figure="value"]');
    expect(figure?.textContent).toContain('-1.4%');
    expect(figure?.textContent).toContain('▼');
    expect(figure?.querySelector('.sr-only')?.textContent).toBe('Down ');
    expect(figure?.className).toContain('text-negative');
    expect(formatFigure({ kind: 'currency', value: 12, currency: 'AUD', change: true }).text).toBe('+A$12.00');
  });
});

describe('loading (phone standard 3a)', () => {
  it('a loading tile shows skeletons for figure and sub line, never the value, in the same box height', () => {
    const loaded = render(<StatTile eyebrow="Capital" figure={{ kind: 'currency', value: 0, currency: 'USD' }} missing="x" sub="Ahead of pace" />);
    const loadedBox = loaded.container.querySelectorAll('div > div');
    const loadedHeights = [...loadedBox].map((d) => d.className);
    cleanup();
    const { container } = render(<StatTile eyebrow="Capital" figure={{ kind: 'currency', value: 0, currency: 'USD' }} missing="x" sub="Ahead of pace" loading />);
    expect(container.querySelectorAll('[data-skeleton]').length).toBe(2);
    expect(container.textContent).not.toContain('$0.00');
    expect(container.textContent).not.toContain('Ahead of pace');
    expect([...container.querySelectorAll('div > div')].map((d) => d.className)).toEqual(loadedHeights);
    for (const s of container.querySelectorAll('[data-skeleton]')) {
      expect(s.className).toContain('bg-ink-3/25');
      expect(s.className).not.toContain('bg-well');
    }
  });

  it('a loading row shows skeletons and never its title or figures', () => {
    const { container } = render(
      <ul>
        <ListRow title="No holdings yet" figures={[{ figure: { kind: 'count', value: 0, unit: 'of 3' }, missing: 'x' }]} loading />
      </ul>,
    );
    expect(container.querySelectorAll('[data-skeleton]').length).toBeGreaterThan(0);
    expect(container.textContent).not.toContain('No holdings yet');
    expect(container.textContent).not.toContain('0 of 3');
  });
});

describe('EmptyState', () => {
  it('both the primary action and the learn-more link are 44px hit areas', () => {
    render(<EmptyState icon={Inbox} message="Add a name and Lyra scores it hourly." action={{ label: 'Add a name', href: '/watchlist' }} learnMore={{ label: 'How scoring works', href: '/education' }} />);
    for (const name of ['Add a name', 'How scoring works']) {
      const link = screen.getByRole('link', { name });
      expect(link.className).toContain('min-h-11');
      expect(link.className).toContain('inline-flex');
      expect(link.className).toContain('items-center');
    }
    expect(screen.getByRole('link', { name: 'How scoring works' }).className).toContain('min-w-11');
    expect(screen.queryByRole('table')).toBeNull();
  });
});

describe('ListRow', () => {
  it('makes the whole row a 44px link; the name may truncate, the figures never do', () => {
    const { container } = render(
      <ul>
        <ListRow
          href="/tickers/NVDA"
          title="NVDA"
          support="NVIDIA, a very long supporting line"
          figures={[
            { figure: { kind: 'currency', value: 1234567.89, currency: 'USD' }, missing: 'x' },
            { figure: { kind: 'percent', value: 3.82 }, missing: 'x', label: 'Day' },
          ]}
        />
      </ul>,
    );
    expect(screen.getByRole('link').className).toContain('min-h-11');
    expect(screen.getByText(/very long supporting line/).className).toContain('truncate');
    const figures = [...container.querySelectorAll('[data-figure="value"]')];
    expect(figures.map((f) => f.textContent?.replace(/\s/g, ''))).toEqual(['$1,234,567.89', '▲Up+3.8%']);
    for (const f of figures) expect(f.className).not.toMatch(/truncate|text-ellipsis|overflow-hidden/);
  });
});
