// @vitest-environment jsdom
/** The numbered dots of ticker-v3.html: a row that starts with its dot, the legend's dot, and the dots' press areas on the line. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { HeadlineRow } from '@/components/ScreenKit';
import { ChartKeys } from '@/components/ScreenKitCharts';

afterEach(cleanup);

describe('a row that starts with its dot', () => {
  const row = (number?: number | null) => render(<ul><HeadlineRow title="US Army, robots" meta="Contract · 11 Sep" href="https://example.com/a" external number={number} /></ul>);

  it('shows the number and says it with the row', () => {
    const { container } = row(2);
    expect(container.querySelector('[data-number-dot]')!.textContent).toBe('2');
    expect(screen.getByRole('link').getAttribute('aria-label')).toBeNull();
    expect(screen.getByRole('link', { name: /^Dot 2 on the chart\. ?US Army, robots/ })).toBeTruthy();
  });

  it('keeps the dot\'s width empty for a row with none', () => {
    const { container } = row(null);
    expect(container.querySelector('[data-number-dot]')).toBeNull();
    expect(container.querySelector('[data-no-dot]')!.className).toContain('w-[20px]');
    expect(container.textContent).not.toContain('Dot');
  });

  it('draws as before when a screen passes nothing', () => {
    const { container } = row();
    expect(container.querySelector('[data-number-dot], [data-no-dot], .sr-only')).toBeNull();
    expect(screen.getByRole('link').firstElementChild!.textContent).toBe('US Army, robotsContract · 11 Sep');
  });
});

describe('the legend\'s numbered dot', () => {
  it('draws the number and what it stands for, after the lines', () => {
    const { container } = render(<ChartKeys label="Lines" keys={[{ name: 'NWR', slot: 'own' }, { name: 'S&P 500', slot: 'index' }, { name: 'Its row under What is new', slot: 'number', number: 1 }]} />);
    const rows = [...container.querySelectorAll('li')];
    expect(rows.map((row) => row.textContent)).toEqual(['NWR', 'S&P 500', '1Its row under What is new']);
    expect(rows[2]!.querySelector('[data-number-dot="1"]')).toBeTruthy();
  });

  it('draws no number for a chart that has none', () => {
    const { container } = render(<ChartKeys label="Lines" keys={[{ name: 'NWR', slot: 'own' }, { name: 'S&P 500', slot: 'index' }]} />);
    expect(container.querySelector('[data-number-dot]')).toBeNull();
    expect(container.querySelectorAll('li')).toHaveLength(2);
  });
});
