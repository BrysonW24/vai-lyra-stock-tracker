/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { FlagsPanel } from '@/components/paper-bot/FlagsPanel';

afterEach(cleanup);

it('gives each alert its own time', () => {
  const flag = (id: string, createdAt: string) => ({ id, kind: 'move', severity: 'warn' as const, message: `NVDA moved ${id}`, createdAt, read: false });
  render(<FlagsPanel flags={[flag('5.2%', '2026-12-23T16:00:00Z'), flag('6.1%', '2026-12-22T16:00:00Z')]} channels={[]} alertsOn onToggleAlerts={() => {}} />);
  const times = screen.getAllByRole('listitem').map((row) => row.querySelector('time'));
  expect(times.map((time) => time?.getAttribute('datetime'))).toEqual(['2026-12-23T16:00:00Z', '2026-12-22T16:00:00Z']);
  for (const time of times) expect(time?.textContent).toMatch(/\d+ Dec, .+ time$/);
});
