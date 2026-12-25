// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DAY_BEFORE, FIVE, FOUR, madeUpPast, PAGE_STATES, ROW_STATES, THREE } from '@/app/visual-library/market-mood/states';
import { MoodScreen } from '../MarketMood';
import { MoodPastCard } from '../MoodPastCard';
import { MoodArc } from '../MoodPictures';
import { MoodRow } from '../MoodRow';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, back: () => {}, refresh: () => {} }), usePathname: () => '/world/mood' }));
afterEach(cleanup);

const words = () => document.body.textContent ?? '';
const page = (name: string) => {
  const { read, past, last } = PAGE_STATES[name]!;
  return render(<MoodScreen read={read} past={<MoodPastCard past={past} />} last={last} lastHref="/world/mood?close=last" />);
};
const GAUGE = 'A mood gauge, not a signal to buy or sell.';

describe('the Market mood page', () => {
  it('shows the reading, its word, its day and its source, and says what it is not', () => {
    page('reading');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Market mood');
    expect(words()).toContain('US shares · Wed 23 Dec close');
    expect(screen.getByRole('img', { name: 'Market mood is 44 out of 100, Even' })).toBeTruthy();
    expect(words()).toContain(GAUGE);
    expect(words()).toContain("Lyra's sum from Yahoo Finance closes · parts shown rounded");
  });

  it('gives each part a ring filled to its rounded score', () => {
    page('reading');
    const rings = within(screen.getByRole('list', { name: "Each part's score" })).getAllByRole('listitem');
    expect(rings.map((ring) => ring.querySelector('.sr-only')!.textContent)).toEqual([
      'Trend, 31 out of 100', 'Calm, 63 out of 100', 'Spread, 48 out of 100', 'Shares or bonds, 55 out of 100', 'Appetite for risk, 23 out of 100',
    ]);
    const filled = (ring: Element) => { const [on, whole] = ring.querySelector('[data-ring]')!.getAttribute('stroke-dasharray')!.split(' ').map(Number); return Math.round((on! / whole!) * 100); };
    expect(rings.map(filled)).toEqual([31, 63, 48, 55, 23]);
  });

  it('keeps the place of a part that could not be read, broken and never a nought, and says why', () => {
    page('four-parts');
    const calm = document.querySelector('[data-part="calm"]')!;
    expect(calm.querySelector('[data-ring]')!.getAttribute('data-ring')).toBe('broken');
    expect(calm.textContent).toBe('Calm, no score?Calm');
    expect([...document.querySelectorAll('[data-part]')].map((ring) => ring.getAttribute('data-part'))).toEqual(FIVE.parts.map(({ part }) => part));
    expect(words()).toContain('From 4 of 5 parts.');
    expect(words()).toContain('Calm could not be read for this close, so it is left out of the average.');
    expect(screen.getByRole('img', { name: 'Market mood is 39 out of 100, Nervous' })).toBeTruthy();
    expect(FOUR.parts.filter(({ score }) => score === null)).toHaveLength(1);
  });

  it('shows no figure for a day with under four parts, and offers the last reading under its own day', () => {
    page('no-reading');
    expect(words()).toContain('Two of the five parts could not be scored, and Lyra needs four.');
    expect(words()).toContain('The last reading was 47 on Tue 22 Dec.');
    expect(screen.getByRole('link', { name: 'Show Tue 22 Dec' }).getAttribute('href')).toBe('/world/mood?close=last');
    expect(document.querySelector('[data-marker]')).toBeNull();
    cleanup();
    page('last-reading');
    expect(words()).toContain('US shares · Tue 22 Dec close');
    expect(screen.getByRole('img', { name: 'Market mood is 47 out of 100, Even' })).toBeTruthy();
  });

  it('tells a failed read, no reading yet and no database apart, with no figure in any', () => {
    const says = (name: string) => { page(name); const said = words(); expect(document.querySelector('[data-marker], [data-ring]')).toBeNull(); cleanup(); return said; };
    expect(says('failed')).toContain('Market mood could not be read just now.');
    expect(says('empty')).toContain('Lyra works one out after each US close.');
    expect(says('none')).toContain('not kept on this copy of Lyra');
  });

  it('explains the sum one tap down: what each part asks and what it is worked out from', () => {
    page('reading');
    const how = screen.getByText('How it works').closest('details')!;
    expect(how.open).toBe(false);
    for (const says of ['Is the market above its usual level?', 'How jumpy are prices?', 'Are most sectors joining in?', 'Which are people choosing?', 'Are risky company bonds wanted?', '40 to 59: Even', '80 to 100: Very confident']) expect(how.textContent).toContain(says);
  });
});

describe('the arc', () => {
  const at = (reading: number) => {
    render(<MoodArc reading={reading} />);
    const mark = document.querySelector('[data-marker]')!;
    const place = [Number(mark.getAttribute('cx')), Number(mark.getAttribute('cy'))];
    cleanup();
    return place;
  };
  it('puts the marker at the left for 0, the top for 50 and the right for 100', () => {
    expect([at(0), at(50), at(100)]).toEqual([[37.5, 134], [155.5, 16], [273.5, 134]]);
  });
});

describe('the past year', () => {
  const card = (past: Parameters<typeof MoodPastCard>[0]['past']) => { render(<MoodPastCard past={past} />); return screen.getByRole('region'); };
  it('draws the mood over the S&P 500, one above the other, and says both ends', () => {
    const drawn = card(madeUpPast(262));
    expect(within(drawn).getByRole('heading').textContent).toBe('The past year');
    expect([...drawn.querySelectorAll('[data-line]')].map((line) => line.getAttribute('data-line'))).toEqual(['Market mood', 'S&P 500']);
    expect(within(drawn).getByRole('img').getAttribute('aria-label')).toMatch(/^Market mood from Tue 23 Dec to Wed 23 Dec: it was 52 at the start and 44 at the end, while the S&P 500 changed [+-]\d+%$/);
    expect(drawn.textContent).toContain('S&P 500 closes: Yahoo Finance');
  });

  it('is named for the day it starts until it is a year long, and stands alone when the index could not be read', () => {
    const drawn = card({ ...madeUpPast(40), index: null });
    expect(within(drawn).getByRole('heading').textContent).toBe('Since 29 Oct');
    expect(drawn.querySelectorAll('[data-line]')).toHaveLength(1);
    expect(drawn.textContent).not.toContain('S&P 500');
  });

  it('breaks the line on a day with no reading, never joining across it', () => {
    const past = madeUpPast(20);
    past.readings[9] = null;
    expect(card(past).querySelectorAll('[data-line="Market mood"]')).toHaveLength(2);
  });

  it('draws a reading alone between two missing days as a dot', () => {
    const past = madeUpPast(20);
    past.readings[8] = null;
    past.readings[10] = null;
    const drawn = card(past);
    expect(drawn.querySelectorAll('[data-line="Market mood"]')).toHaveLength(2);
    const dots = [...drawn.querySelectorAll<HTMLElement>('[data-dot]')];
    expect(dots.map((dot) => dot.getAttribute('data-dot'))).toEqual(['Market mood']);
    expect(parseFloat(dots[0]!.style.top)).toBeCloseTo(100 - past.readings[9]!, 5);
  });

  it('draws nothing from a few readings, and says a failed read failed', () => {
    const few = card(madeUpPast(4));
    expect(few.textContent).toContain('4 so far.');
    expect(few.querySelector('svg [data-line]')).toBeNull();
    cleanup();
    expect(card(null).textContent).toContain('The past readings could not be read just now.');
  });
});

describe("Home's row", () => {
  it('opens Market mood in every state, and shows a figure only when there is one', () => {
    const said = Object.fromEntries(ROW_STATES.map(([name, read]) => {
      render(<MoodRow read={read} />);
      const row = screen.getByRole('link');
      expect(row.getAttribute('href')).toBe('/world/mood');
      const text = row.textContent;
      cleanup();
      return [name, text];
    }));
    expect(said).toEqual({
      drawn: 'Market moodUS shares, YahooWed 23 Dec close44Even',
      waiting: 'Market moodUS sharesReading',
      highest: 'Market moodUS shares, YahooWed 23 Dec close100Very confident',
      lowest: 'Market moodUS shares, YahooWed 23 Dec close0Very nervous',
      'no-reading': 'Market moodUS sharesNo reading Wed 23 Dec',
      failed: 'Market moodUS sharesNot read just now',
      empty: 'Market moodUS sharesNo reading yet',
    });
    expect([THREE.reading, DAY_BEFORE.reading]).toEqual([null, 47]);
  });
});
