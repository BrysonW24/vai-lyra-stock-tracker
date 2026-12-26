/** @vitest-environment jsdom */
/** Each alert on Practice trading says when it was raised: the time today, and the day too once it is older. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FlagsPanel } from '../FlagsPanel';
import type { Flag } from '../paper-bot-types';

const alert = (id: string, createdAt: string): Flag => ({ id, kind: 'position_move', severity: 'warn', message: 'NWR paper position down -6.2%', symbol: 'NWR', createdAt, read: false });
const times = (...flags: Flag[]) => {
  const { container } = render(<FlagsPanel flags={flags} channels={[]} alertsOn onToggleAlerts={() => {}} />);
  return [...container.querySelectorAll('[data-alert-time]')].map((line) => line.textContent);
};

beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-26T12:30:00Z'), toFake: ['Date'] }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('gives the time of an alert from today, and the day of an older one', () => {
  const [today, older] = times(alert('a', '2026-12-26T12:28:00Z'), alert('b', '2026-12-24T12:30:00Z'));
  expect(today).toMatch(/^At \d{1,2}:\d{2} [ap]m$/);
  expect(older).toMatch(/^On 2[45] Dec at \d{1,2}:\d{2} [ap]m$/);
});

it('says so when the time is not known', () => {
  expect(times(alert('a', ''))).toEqual(['Time not known']);
});
