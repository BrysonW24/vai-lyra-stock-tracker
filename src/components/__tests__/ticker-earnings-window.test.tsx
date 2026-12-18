// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { NextCatalyst } from '@/components/tickers/TickerInsightsPanel';
import { CALENDAR_AHEAD_DAYS } from '@/lib/calendar';

afterEach(cleanup);

/** Row 426 (V4-032): "no scheduled earnings" names the window it looked in and where to look further. */
describe('the ticker page with no earnings date', () => {
  it('names the calendar window and links to the calendar', () => {
    render(<NextCatalyst symbol="NVDA" events={[]} eventsSource="live" pageMode="supabase" />);
    expect(screen.getByText(new RegExp(`No earnings date for NVDA in the next ${CALENDAR_AHEAD_DAYS} days of the calendar`))).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open the calendar' }).getAttribute('href')).toBe('/calendar');
    expect(document.body.textContent).not.toMatch(/in the window/);
  });

  it('reads the same window the live calendar reads', () => {
    expect(CALENDAR_AHEAD_DAYS).toBe(35);
  });
});
