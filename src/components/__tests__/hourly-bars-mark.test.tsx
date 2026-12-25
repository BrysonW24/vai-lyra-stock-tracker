// @vitest-environment jsdom
/**
 * Row 589: a row that is the worker's last hourly scan says so where a tooltip never shows. The radar's
 * phone row and the Model Lab's radar evidence carry a visible "hourly bars" mark; Solo never does, since
 * Solo has no stored scan (its rows are read live or are samples).
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignalTable } from '@/components/SignalTable';
import { hourlyMark } from '@/components/HourlyBarsMark';
import { SimpleWatching } from '@/components/simple/SimpleWatching';
import { StrategyLab } from '@/components/strategy/StrategyLab';
import { RadarDetail } from '@/components/models/lab/ResultsView';
import { demoDashboardData } from '@/lib/demo-data';
import { HOURLY_MARK, isStoredRead } from '@/lib/bar-basis';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

let configured = true;
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => configured }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

beforeEach(() => {
  installMemoryStorage();
  configured = true;
});
afterEach(cleanup);

const [a, b, c] = demoDashboardData.signals;
const stored = { ...a, scoredOn: undefined, sample: undefined, score: 90 };
const daily = { ...b, scoredOn: 'daily' as const, sample: undefined, score: 80 };
const sample = { ...c, scoredOn: undefined, sample: true, score: 70 };
const phoneRow = (container: HTMLElement, symbol: string) =>
  [...container.querySelectorAll('[data-view="list"] button')].find((row) => row.textContent?.includes(symbol)) as HTMLElement;
const marked = (el: Element) => el.querySelector('[data-hourly-mark]') !== null;

describe('the hourly bars mark (row 589)', () => {
  it('marks the phone row of a stored hourly scan, and only that row', () => {
    const { container } = render(<SignalTable signals={[stored, daily, sample]} />);
    expect(marked(phoneRow(container, stored.symbol))).toBe(true);
    expect(phoneRow(container, stored.symbol).querySelector('[data-hourly-mark]')?.textContent).toBe(HOURLY_MARK);
    expect(marked(phoneRow(container, daily.symbol))).toBe(false);
    expect(marked(phoneRow(container, sample.symbol))).toBe(false);
  });

  it('never marks a phone row in Solo, or on the Solo personalised radar', () => {
    configured = false;
    const solo = render(<SignalTable signals={[stored]} />);
    expect(marked(phoneRow(solo.container, stored.symbol))).toBe(false);
    cleanup();
    configured = true;
    const personal = render(<SignalTable signals={[stored]} soloPersonalize />);
    expect(marked(phoneRow(personal.container, stored.symbol))).toBe(false);
  });

  it('marks the Model Lab radar evidence of a stored scan, but not in Solo and not on a daily read', () => {
    expect(marked(render(<RadarDetail s={stored} />).container)).toBe(true);
    cleanup();
    expect(marked(render(<RadarDetail s={daily} />).container)).toBe(false);
    cleanup();
    configured = false;
    expect(marked(render(<RadarDetail s={stored} />).container)).toBe(false);
  });

  it("gives a score the close it counts to, never the time Lyra read it", () => {
    const text = (signal: Parameters<typeof RadarDetail>[0]['s']) => render(<RadarDetail s={signal} />).container.textContent;
    const read = { lastUpdated: '2026-12-11T20:45:00Z' };
    expect(text({ ...daily, ...read, scoredDay: '2026-12-10' })).toContain('Scored at the Thu 10 Dec close, on Yahoo Finance prices.');
    cleanup();
    expect(text({ ...stored, ...read, scoredDay: undefined })).toContain('Scored on the bar at ');
    expect(document.body.textContent).not.toMatch(/Last updated|2026-12-11T/);
  });

  it('marks only the stored row in a list that mixes both kinds (26 Dec 2026)', () => {
    const rows = [stored, daily].map((signal) => ({ ...signal, lifecycleState: 'unchanged' as const }));
    const data = { ...demoDashboardData, mode: 'supabase' as const, generatedFrom: 'supabase' as const, signals: rows, watchlist: rows.map(({ symbol, companyName }) => ({ ...demoDashboardData.watchlist[0]!, symbol, companyName })) };
    const { container } = render(<SimpleWatching data={data} />);
    const marks = [...container.querySelectorAll('[data-hourly-mark]')];
    expect(marks).toHaveLength(1);
    expect(marks[0]!.closest('li')?.textContent).toContain(stored.symbol);
  });

  it('marks nothing on Strategy Lab in Solo, and gives no mark to a daily, sample or unscored row', () => {
    configured = false;
    expect(marked(render(<StrategyLab signals={[stored, daily]} />).container)).toBe(false);
    expect(hourlyMark(stored)).toBeUndefined();
    configured = true;
    expect(hourlyMark(stored)).toBeDefined();
    for (const row of [daily, sample, { ...stored, score: null }, { ...stored, score: Number.NaN }, undefined]) expect(hourlyMark(row as typeof stored)).toBeUndefined();
  });

  it('the Solo flag overrides an unset scoredOn', () => {
    expect(isStoredRead({ scoredOn: undefined }, true)).toBe(false);
    expect(isStoredRead({ scoredOn: undefined }, false)).toBe(true);
  });
});
