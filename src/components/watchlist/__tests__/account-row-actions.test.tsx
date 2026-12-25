// @vitest-environment jsdom
/** Edit level and Remove on an account row: the form saves to that row, and Remove asks the server by id. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';
import { WatchTriggers } from '@/components/watchlist/WatchTriggers';
import type { WatchlistRow } from '@/types/scanner';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/lib/use-split-history', () => ({ useSplitHistory: () => () => ({ splits: [] }) }));

const row = {
  id: 'row-1', symbol: 'NVDA', companyName: 'NVIDIA', category: 'Chips', targetBuyZone: 100, currentPrice: 130, distanceToTarget: 30, signalScore: 50, scoreDelta: 0,
  signalStatus: 'watch', triggerState: 'not_ready', targetSignalScore: 60, rsi: 45, macdHistogram: 0, volumeRatio: 1, alertStatus: '', notes: 'chips',
  explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
} as unknown as WatchlistRow;

let sent: Array<{ method: string; body: Record<string, unknown> }> = [];
beforeEach(() => {
  sent = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/watchlist') sent.push({ method: init!.method!, body: JSON.parse(String(init!.body)) as Record<string, unknown> });
    return new Response(JSON.stringify({ ok: true }));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const page = () => (
  <>
    <div id="watch-rule">
      <AddWatchRuleForm />
    </div>
    <WatchTriggers rows={[row]} signals={[]} soloMode={false} simple />
  </>
);

describe('an account watch row', () => {
  it('opens on one main button, with Edit level and Remove one tap down in More', () => {
    const { container } = render(page());
    fireEvent.click(screen.getByRole('button', { name: 'NVDA details' }));
    const row = container.querySelector('[data-watch-list] > li')!;
    // One main button, to the name's own page.
    const main = [...row.querySelectorAll('a')].filter((link) => link.textContent === 'Open NVDA');
    expect(main).toHaveLength(1);
    expect(main[0]!.getAttribute('href')).toBe('/tickers/NVDA');
    // The rest sit inside a closed More row, and nowhere else in the opened name.
    const more = row.querySelector('[data-row-more] details')!;
    expect(more.hasAttribute('open')).toBe(false);
    expect(more.querySelector('summary')!.textContent).toContain('More');
    const inMore = [...more.querySelectorAll('button')].map((button) => button.getAttribute('aria-label'));
    expect(inMore).toEqual(['Edit watch rule for NVDA', 'Stop watching NVDA']);
    const outside = [...row.querySelectorAll('button')].filter((button) => !more.contains(button)).map((button) => button.getAttribute('aria-label') ?? button.textContent);
    expect(outside.some((name) => /Edit watch rule|Stop watching/.test(name ?? ''))).toBe(false);
  });

  it('saves an edited level to that row', async () => {
    render(page());
    fireEvent.click(screen.getByRole('button', { name: 'NVDA details' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit watch rule for NVDA' }));
    const level = document.querySelector<HTMLInputElement>('input[name="targetPrice"]')!;
    await waitFor(() => expect(level.value).toBe('100'));
    fireEvent.change(level, { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].method).toBe('PATCH');
    expect(sent[0].body).toMatchObject({ id: 'row-1', targetPrice: '120', notes: 'chips' });
  });

  it('takes focus without moving the page, then brings the form to the top, once', async () => {
    const steps: unknown[] = [];
    const focus = vi.spyOn(HTMLInputElement.prototype, 'focus').mockImplementation(function (this: HTMLInputElement, how) { steps.push(['focus', this.name, how]); });
    Element.prototype.scrollIntoView = function (this: Element, how) { steps.push(['scroll', this.id, how]); };
    try {
      render(page());
      fireEvent.click(screen.getByRole('button', { name: 'NVDA details' }));
      fireEvent.click(screen.getByRole('button', { name: 'Edit watch rule for NVDA' }));
      await waitFor(() => expect(steps).toEqual([
        ['focus', 'targetPrice', { preventScroll: true }],
        ['scroll', 'watch-rule', { block: 'start', behavior: 'instant' }],
      ]));
    } finally {
      focus.mockRestore();
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    }
  });

  it('removes by id and reads the page again', async () => {
    render(page());
    fireEvent.click(screen.getByRole('button', { name: 'NVDA details' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop watching NVDA' }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(sent).toEqual([{ method: 'DELETE', body: { id: 'row-1' } }]);
  });
});
