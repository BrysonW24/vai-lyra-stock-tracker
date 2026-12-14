// @vitest-environment jsdom
/**
 * Row 518. D2: Example, Sample and Stale are one mark each, the same chip in the same shape wherever
 * a figure is not live fact. D3: the live wire never lists sample and live rows together. D4: the
 * weather on Home names where it comes from. These render the screens and read the marks they draw.
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DATA_MARK_CLASS, DataLabel } from '@/components/phone/DataLabel';
import { ExampleNote } from '@/components/activation/ExampleNote';
import { SampleNote } from '@/components/SampleNote';
import { LiveWire } from '@/components/LiveWire';
import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { CalendarView } from '@/components/calendar/CalendarView';
import { LocalContextBar } from '@/components/LocalContextBar';
import type { CalendarEvent } from '@/lib/calendar';
import type { FeedItem } from '@/lib/feed';
import type { SignalRow } from '@/types/scanner';

vi.mock('@/components/RotatingFaces', () => ({ RotatingFaces: () => null }));
vi.mock('@/components/SourceFavicon', () => ({ SourceFavicon: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const marksIn = (el: Element) => [...el.querySelectorAll('[data-mark]')];
const WORD = { example: 'Example', sample: 'Sample', stale: 'Stale' } as const;

function expectOneShape(el: Element) {
  const marks = marksIn(el);
  expect(marks.length).toBeGreaterThan(0);
  for (const mark of marks) {
    const kind = mark.getAttribute('data-mark') as keyof typeof WORD;
    expect(mark.getAttribute('class')).toBe(DATA_MARK_CLASS);
    expect(mark.textContent).toBe(WORD[kind]);
  }
  return marks.map((mark) => mark.getAttribute('data-mark'));
}

const row = (id: string, sample: boolean): FeedItem => ({ id, kind: 'news', tone: 'neutral', text: `Headline ${id}`, time: '2026-12-10T00:00:00Z', source: 'Wire', ...(sample ? { sample: true } : {}) });

describe('one mark each for Example, Sample and Stale (D2)', () => {
  it('is the same chip on the screen label, the setup scene note and the hand-written note', () => {
    const { container } = render(
      <div>
        <DataLabel kind="example" />
        <DataLabel kind="sample" />
        <DataLabel kind="stale" />
        <ExampleNote />
        <SampleNote label="Written research, not a live feed">Edited by hand.</SampleNote>
      </div>,
    );
    expect(expectOneShape(container)).toEqual(['example', 'sample', 'stale', 'example', 'sample']);
  });

  it('marks a stale IPO list Stale beside its heading; a sample list keeps its Example marks only', () => {
    for (const [source, kinds] of [['stale', ['stale']], ['sample', []], ['live', []]] as const) {
      const { container, unmount } = render(<IpoExplorer ipos={[]} source={source} updatedAt="2026-12-01T00:00:00Z" />);
      const heading = screen.getByRole('heading', { level: 1 });
      expect(heading.textContent?.trim()).toBe('New listings');
      expect(marksIn(heading.parentElement!).map((mark) => mark.getAttribute('data-mark'))).toEqual([...kinds]);
      if (kinds.length) expectOneShape(container);
      unmount();
    }
  });

  it('uses the same Sample mark on a sample calendar, and none on a live one', () => {
    const events: CalendarEvent[] = [{ id: 'e1', date: '2026-12-15', type: 'macro', ticker: null, title: 'FOMC Interest Rate Decision', importance: 'high' }];
    const signals = [] as SignalRow[];
    const sample = render(<CalendarView signals={signals} events={events} source="sample" todayIso="2026-12-10" />);
    expect(new Set(expectOneShape(sample.container))).toEqual(new Set(['sample']));
    sample.unmount();
    const live = render(<CalendarView signals={signals} events={events} source="live" todayIso="2026-12-10" />);
    expect(marksIn(live.container)).toHaveLength(0);
  });
});

describe('the live wire never mixes sample and live rows (D3)', () => {
  it('leaves the sample rows off while a live row is there, and says so', () => {
    const { container } = render(<LiveWire items={[row('live', false), row('s1', true), row('s2', true)]} intelligenceIsSample={false} />);
    expect(screen.getByText('Headline live')).toBeTruthy();
    expect(screen.queryByText('Headline s1')).toBeNull();
    expect(screen.queryByText('Headline s2')).toBeNull();
    expect(marksIn(container)).toHaveLength(0);
    expect(screen.getByText('Live')).toBeTruthy();
    expect(container.textContent).toContain('2 sample rows are left off, so sample and live rows are never mixed in one list.');
  });

  it('shows an all-sample wire under one Sample mark', () => {
    const { container } = render(<LiveWire items={[row('s1', true), row('s2', true)]} intelligenceIsSample={false} />);
    expect(screen.getByText('Headline s1')).toBeTruthy();
    expect(expectOneShape(container)).toEqual(['sample']);
    expect(container.textContent).not.toContain('left off');
  });
});

describe('the weather names its source (D4)', () => {
  it('says the temperature is from Open-Meteo, with a link', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
      ok: true,
      json: async () =>
        url.includes('geocoding')
          ? { results: [{ name: 'Sydney', latitude: -33.9, longitude: 151.2, country_code: 'AU' }] }
          : { current: { temperature_2m: 21.4, weather_code: 1 } },
    })));
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone: 'Australia/Sydney' } as Intl.ResolvedDateTimeFormatOptions);
    const { container } = render(<LocalContextBar />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const weather = await vi.waitFor(() => {
      const el = container.querySelector('[data-weather]');
      if (!el) throw new Error('no weather yet');
      return el;
    });
    expect(weather.textContent).toContain('21°C');
    expect(weather.textContent).toContain('from');
    expect(screen.getByRole('link', { name: 'Open-Meteo' }).getAttribute('href')).toBe('https://open-meteo.com/');
    vi.restoreAllMocks();
  });
});
