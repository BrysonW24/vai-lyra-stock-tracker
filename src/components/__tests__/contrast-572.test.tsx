// @vitest-environment jsdom
/**
 * Row 572, the low-contrast pieces left after #466:
 * - /filings was drawn in fixed dark colours, so its labels sat at 3.4 to 1 (#5e6b78 on #0d141c) and
 *   its row separators at 1.08 to 1; it now uses the theme tokens.
 * - /usage put mid-grey counts on an amber tint that reached 85%, 2.0 to 1 dark and 2.9 light; the
 *   tint now stops at 56% and every word on it is full ink (4.69 dark, 6.53 light at the strongest).
 * - /paper-bot drew "Notified when" in accent at 70%, 2.86 to 1 in light; it is full accent, 4.75.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FilingsView } from '@/components/filings/FilingsView';
import { FlagsPanel } from '@/components/paper-bot/FlagsPanel';
import { UsageDashboard } from '@/components/UsageDashboard';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('@/lib/usage-store', async () => {
  const { emptyUsage, recordVisit } = await import('@/lib/usage');
  const now = '2026-12-11T00:00:00Z';
  let rec = emptyUsage(now);
  for (const [surface, times] of [['/radar', 40], ['/portfolio', 12], ['/filings', 2]] as const) {
    for (let i = 0; i < times; i += 1) rec = recordVisit(rec, surface, 30_000, now);
  }
  return { getUsage: () => rec, clearUsage: () => {} };
});

beforeEach(() => installMemoryStorage());
afterEach(cleanup);

const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
const fixedColours = (root: Element) =>
  [...root.querySelectorAll('*')].flatMap((el) => classesOf(el).filter((cls) => /^(?:text|bg|border|divide)-\[#/.test(cls)));

describe('/filings draws in theme colours (row 572)', () => {
  it('uses tokens for every word, panel and separator', () => {
    const { container } = render(<FilingsView />);
    // Only the two decorative violet marks (an icon and a quote edge) keep a fixed colour.
    expect(fixedColours(container).every((cls) => cls === 'border-[#3a2f55]' || cls === 'text-[#a78bfa]')).toBe(true);
    // Example filings and transcripts are withheld until verified rows exist. In that
    // state there are no lists to separate, but the visible note still uses tokens.
    const lists = container.querySelectorAll('.divide-y');
    for (const list of lists) expect(classesOf(list)).toContain('divide-line-strong');
  });

  it('gives every small line 12px on a phone', () => {
    const { container } = render(<FilingsView />);
    for (const el of container.querySelectorAll('[class*="text-[10px]"], [class*="text-[11px]"]')) {
      expect(classesOf(el), el.textContent?.slice(0, 30)).toContain('max-md:text-xs');
    }
  });
});

describe('/usage heat map words (row 572)', () => {
  it('draws every label and count in full ink, on a tint that stops at 56%', async () => {
    render(<UsageDashboard />);
    const tiles = (await screen.findAllByRole('link')).filter((a) => /visits?$/.test(a.textContent ?? ''));
    expect(tiles.length).toBeGreaterThan(0);
    for (const tile of tiles) {
      for (const span of tile.querySelectorAll('span')) {
        expect(classesOf(span)).toContain('text-ink');
        expect(classesOf(span).some((cls) => /^text-(ink-[23]|accent-tint)$/.test(cls))).toBe(false);
      }
      const tint = Number(tile.style.backgroundColor.match(/var\(--lyra-accent\) (\d+)%/)?.[1]);
      expect(tint).toBeGreaterThanOrEqual(10);
      expect(tint).toBeLessThanOrEqual(56);
    }
  });
});

describe('/paper-bot alert line (row 572)', () => {
  it('says "Notified when" in full accent, 12px on a phone', () => {
    render(<FlagsPanel flags={[]} channels={[]} alertsOn onToggleAlerts={() => {}} />);
    const line = screen.getByText(/Notified when any position moves/);
    expect(classesOf(line)).toContain('text-accent');
    expect(classesOf(line).some((cls) => /^text-accent\//.test(cls))).toBe(false);
    expect(classesOf(line)).toContain('max-md:text-xs');
  });
});
