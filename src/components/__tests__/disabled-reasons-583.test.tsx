// @vitest-environment jsdom
/**
 * Row 583: buttons that wait on the reader say in words what they wait for. Each one stays in the
 * tab order (aria-disabled, not disabled), carries the reason through aria-describedby, refuses
 * the click until the reader has done the thing, and drops the reason once they have.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => false,
}));
vi.mock('@/lib/account', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/account')>()),
  loadLock: () => ({ enabled: true, pinHash: 'not-a-real-hash' }),
}));
const memory = vi.hoisted(() => ({ write: vi.fn(async () => true) }));
vi.mock('@/lib/knows/memory', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/knows/memory')>()),
  readMemory: async () => ({ status: 'on', facts: [] }),
  writeMemory: memory.write,
}));

import { FeedbackWidget } from '@/components/FeedbackWidget';
import { MemoryPanel } from '@/components/account/MemoryPanel';
import { PinGate } from '@/components/PinGate';
import { HoldingsEditor } from '@/components/portfolio/HoldingsEditor';
import { TradeJournal } from '@/components/trades/TradeJournal';
import type { DashboardData } from '@/types/scanner';

const fetchSpy = vi.fn(async (url: string) =>
  new Response(JSON.stringify(url === '/api/signals' ? { ok: true, signal: { score: 64, status: 'watchlist_setup' } } : { ok: true, account: false, owner: null, reasons: [] })),
);
beforeEach(() => {
  installMemoryStorage();
  fetchSpy.mockClear();
  memory.write.mockClear();
  vi.stubGlobal('fetch', fetchSpy);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The button waits, says why in words tied to it, and can still be reached by keyboard. */
function expectWaiting(button: HTMLButtonElement, reason: string) {
  expect(button.disabled).toBe(false);
  expect(button.getAttribute('aria-disabled')).toBe('true');
  const why = screen.getByText(reason);
  expect(why.id).toBeTruthy();
  expect(button.getAttribute('aria-describedby')).toBe(why.id);
  expect((why.getAttribute('class') ?? '').split(/\s+/)).toContain('text-xs');
  button.focus();
  expect(document.activeElement).toBe(button);
}
function expectReady(button: HTMLButtonElement, reason: string) {
  expect(screen.queryByText(reason)).toBeNull();
  expect(button.getAttribute('aria-disabled')).not.toBe('true');
  expect(button.getAttribute('aria-describedby')).toBeNull();
}

describe('buttons that wait on the reader say why (row 583)', () => {
  it('feedback: Send waits for a message', () => {
    render(<FeedbackWidget open onClose={() => {}} />);
    const send = screen.getByText('Send feedback', { selector: 'button' }) as HTMLButtonElement;
    expectWaiting(send, 'Write your feedback above to send it.');
    fetchSpy.mockClear(); // opening the box asks where feedback goes; the tap must send nothing
    fireEvent.click(send);
    expect(fetchSpy).not.toHaveBeenCalled();
    fireEvent.change(document.querySelector('textarea') as HTMLTextAreaElement, { target: { value: 'a bug' } });
    expectReady(send, 'Write your feedback above to send it.');
  });

  it('PIN: Unlock waits for all four digits', async () => {
    render(<PinGate />);
    const unlock = (await screen.findByRole('button', { name: 'Unlock' })) as HTMLButtonElement;
    expectWaiting(unlock, 'Enter all four digits to unlock.');
    fireEvent.click(unlock);
    expect(screen.queryByText('Incorrect PIN.')).toBeNull();
    fireEvent.change(screen.getByLabelText('PIN'), { target: { value: '1234' } });
    expectReady(unlock, 'Enter all four digits to unlock.');
  });

  it('memory: Add waits for something to remember', async () => {
    render(<MemoryPanel signedIn solo={false} />);
    const add = (await screen.findByRole('button', { name: 'Add' })) as HTMLButtonElement;
    expectWaiting(add, 'Type something for Lyra to remember, then add it.');
    fireEvent.click(add);
    expect(memory.write).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('A fact to remember'), { target: { value: 'I hold for weeks' } });
    expectReady(add, 'Type something for Lyra to remember, then add it.');
  });

  it('trade journal: Save waits for a reason', async () => {
    render(<TradeJournal trades={[{ id: 'local-1', symbol: 'NVDA', created_at: new Date().toISOString() }]} />);
    const box = await screen.findByLabelText('Your reason for the NVDA trade');
    const save = screen.getByText('Save', { selector: 'button' }) as HTMLButtonElement;
    expectWaiting(save, 'Write a reason to save it.');
    const before = fetchSpy.mock.calls.length;
    fireEvent.click(save);
    await waitFor(() => expect(fetchSpy.mock.calls.length).toBe(before));
    fireEvent.change(box, { target: { value: 'Pullback to my level' } });
    expectReady(save, 'Write a reason to save it.');
  });

  it('adding a holding: the compact Save action says what each field waits for', () => {
    render(<HoldingsEditor data={{ mode: 'solo', generatedFrom: 'demo', portfolio: [] } as unknown as DashboardData} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add holding' }));
    const add = screen.getByRole('button', { name: 'Add holding' }) as HTMLButtonElement;
    expectWaiting(add, 'Type a ticker symbol, like NVDA, to go on.');
    fireEvent.click(add);
    expect(window.localStorage.getItem('lyra.portfolio.holdings')).toBeNull();
    fireEvent.change(screen.getByLabelText('Ticker'), { target: { value: 'zzz' } });
    expectWaiting(add, 'Enter how many shares you hold to go on.');
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '2' } });
    expectWaiting(add, 'Enter the price you paid to go on.');
    fireEvent.change(screen.getByLabelText(/Average buy price/), { target: { value: '8' } });
    expectReady(add, 'Enter the price you paid to go on.');
  });
});
