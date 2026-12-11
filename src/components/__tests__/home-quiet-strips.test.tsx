// @vitest-environment jsdom
/** Row 454 (V4-132, V4-134): the home screen speaks to the reader, reads each figure once, and drops empty strips. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CatalystCountdown } from '@/components/CatalystCountdown';
import { IntelligenceTicker } from '@/components/IntelligenceTicker';
import { MacroContextStrip } from '@/components/MacroContextStrip';
import { MarketContextStrip } from '@/components/MarketContextStrip';
import { demoIntelligenceFeed } from '@/lib/intelligence';
import { getMacroContext } from '@/lib/macro-context';
import { demoMarketContext } from '@/lib/market-context';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** The links a screen reader or the Tab key reaches: not inside an aria-hidden subtree. */
const readable = (root: HTMLElement, selector: string) =>
  [...root.querySelectorAll<HTMLElement>(selector)].filter((el) => !el.closest('[aria-hidden="true"]'));

describe('Big moments with nothing loaded', () => {
  it('says no dates are loaded, with no note to the maintainers', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2099-01-01T00:00:00Z'));
    const { container } = render(<CatalystCountdown events={[]} calendarSource="live" pageMode="supabase" />);
    const text = container.textContent ?? '';
    expect(text).toContain('No dates loaded yet. This is not a sign the calendar is clear.');
    expect(text).not.toMatch(/curated|refreshed|due an update|curating/i);
  });
});

describe('the news strip', () => {
  it('is left out when there is nothing to stream', () => {
    for (const source of ['live', 'sample', 'unavailable'] as const) {
      const { container } = render(<IntelligenceTicker feed={[]} source={source} pageMode="solo" />);
      expect(container.innerHTML).toBe('');
      cleanup();
    }
  });

  it('lets a screen reader and the Tab key reach each headline once', () => {
    const { container } = render(<IntelligenceTicker feed={demoIntelligenceFeed} source="sample" pageMode="demo" />);
    const links = container.querySelectorAll('a');
    expect(links).toHaveLength(demoIntelligenceFeed.length * 2);
    expect(readable(container, 'a')).toHaveLength(demoIntelligenceFeed.length);
    const copies = [...links].filter((a) => a.getAttribute('aria-hidden') === 'true');
    expect(copies.every((a) => a.tabIndex === -1)).toBe(true);
  });
});

describe('the moving market strips on a phone', () => {
  it('hide the loop copy of the markets tape', () => {
    const { container } = render(<MarketContextStrip data={demoMarketContext} />);
    const tape = container.querySelector('.context-track') as HTMLElement;
    const all = tape.querySelectorAll('a');
    expect(readable(tape, 'a')).toHaveLength(all.length / 2);
  });

  it('hide the loop copy of the Australian figures', async () => {
    const { container } = render(<MacroContextStrip data={await getMacroContext()} />);
    const tape = container.querySelector('.macro-track') as HTMLElement;
    const all = tape.querySelectorAll(':scope > a, :scope > span');
    expect(all.length).toBeGreaterThan(0);
    expect(readable(tape, ':scope > a, :scope > span')).toHaveLength(all.length / 2);
  });
});
