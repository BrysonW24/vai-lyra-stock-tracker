// @vitest-environment jsdom
/** The server and the browser read the clock at different moments; the first render must still match. */
import { act, cleanup } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiveWire } from '@/components/LiveWire';
import { SimpleScores } from '@/components/simple/SimpleScores';
import { demoDashboardData } from '@/lib/demo-data';

const READ = '2026-12-07T09:00:00.000Z';
const at = (seconds: number) => vi.setSystemTime(new Date(Date.parse(READ) + seconds * 1000));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function serverThenBrowser(element: React.ReactElement) {
  vi.useFakeTimers({ toFake: ['Date'] });
  at(40);
  const host = document.body.appendChild(document.createElement('div'));
  host.innerHTML = renderToString(element);
  const serverText = host.textContent ?? '';
  at(41);
  const mismatches: unknown[] = [];
  const root = await act(async () => hydrateRoot(host, element, { onRecoverableError: (error) => mismatches.push(error) }));
  const text = host.textContent ?? '';
  act(() => root.unmount());
  host.remove();
  return { serverText, text, mismatches };
}

describe('relative times on a server-rendered screen', () => {
  const data = { ...demoDashboardData, mode: 'supabase' as const, generatedFrom: 'supabase' as const, latestRun: { ...demoDashboardData.latestRun, status: 'success' as const, finishedAt: READ } };

  it.each([
    ['the scores card', <SimpleScores key="s" data={data} />],
  ])('hydrates %s without a mismatch and then says how long ago', async (_name, element) => {
    const { serverText, text, mismatches } = await serverThenBrowser(element);
    expect(mismatches).toEqual([]);
    expect(serverText).not.toMatch(/seconds? ago/);
    expect(text).toContain('41 seconds ago');
  });

  // The wire prints each row's time of day in the zone it is given, so there is no "ago" to disagree about.
  it('hydrates the news wire without a mismatch, with the same time of day on both sides', async () => {
    const { serverText, text, mismatches } = await serverThenBrowser(
      <LiveWire items={[{ id: '1', kind: 'news', tone: 'neutral', text: 'Headline', time: READ, source: 'Wire' }]} zone="Australia/Sydney" todayIso="2026-12-07" />,
    );
    expect(mismatches).toEqual([]);
    expect(serverText).toContain('8:00pm');
    expect(text).toContain('8:00pm');
  });
});
