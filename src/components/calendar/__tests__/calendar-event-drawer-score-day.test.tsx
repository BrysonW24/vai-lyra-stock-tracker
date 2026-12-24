// @vitest-environment jsdom
/** An opened event shows the score it stands on, and the close that score counts to. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { CalendarEventDrawer } from '@/components/calendar/CalendarEventDrawer';
import type { CalendarEvent } from '@/lib/calendar';
import { demoDashboardData } from '@/lib/demo-data';
import type { SignalRow } from '@/types/scanner';

afterEach(cleanup);

const signal: SignalRow = { ...demoDashboardData.signals[0], symbol: 'NVDA', score: 72, sample: false };
const event: CalendarEvent = { id: 'nvda-earnings', type: 'earnings', ticker: 'NVDA', title: 'NVDA earnings', date: '2026-12-30', importance: 'high' };
const opened = (row: SignalRow) => {
  render(<CalendarEventDrawer event={event} signals={[row]} source="live" todayIso="2026-12-24" held={false} watched={false} onClose={() => {}} />);
  return document.body.textContent ?? '';
};

it('opens on a scored name and dates the score by its own close', () => {
  const text = opened({ ...signal, scoredDay: '2026-12-23' });
  expect(text).toContain('Score at last scan');
  expect(text).toContain('72');
  expect(text).toContain('At the Wed 23 Dec close');
});

it('gives no day to a score whose day was not kept', () => {
  const text = opened({ ...signal, scoredDay: undefined });
  expect(text).toContain('72');
  expect(text).not.toMatch(/At the .* close/);
});
