// @vitest-environment jsdom
/** The import screen when the reader has to help: columns to name, a market to say, a row to correct. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));

import { ImportHoldings } from '@/components/portfolio/ImportHoldings';

const OWN = ['Deal,Holding,Number held,Paid each,Bought on', 'Buy,BHP,100,45,03/02/2026', 'Buy,CSL,5,250,04/02/2026'].join('\n');
let sent: { holdings: Record<string, unknown>[] }[];

const choose = (text: string) =>
  fireEvent.change(screen.getByLabelText(/choose a file/i), {
    target: { files: [{ name: 'mine.csv', size: text.length, text: async () => text }] },
  });
const pick = (label: string, index: number) => fireEvent.change(screen.getByLabelText(label), { target: { value: String(index) } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

async function match() {
  render(<ImportHoldings held={[]} />);
  choose(OWN);
  await screen.findByText('Match the columns');
  pick('Share code', 1);
  pick('Number of shares', 2);
  pick('Price for one share', 3);
  pick('Trade date', 4);
  press('Read the file');
  await screen.findByText('Which market are these codes on?');
}

beforeEach(() => {
  sent = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/holdings/actions') return { ok: true, status: 200, json: async () => ({ actions: {} }) };
    sent.push(JSON.parse(String(init.body)));
    return { ok: true, status: 200, json: async () => ({ ok: true, held: [], failed: [] }) };
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('helping Lyra read a file', () => {
  it('asks which column is which, showing the first value of each, and waits for the three it needs', async () => {
    render(<ImportHoldings held={[]} />);
    choose(OWN);
    await screen.findByText('Match the columns');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(within(screen.getByLabelText('Share code')).getByText('Holding: BHP')).toBeTruthy();
    expect(screen.getByText('Choose the column for share code first.')).toBeTruthy();
    press('Read the file');
    expect(screen.getByText('Match the columns')).toBeTruthy();
    pick('Share code', 1);
    pick('Number of shares', 1);
    pick('Price for one share', 3);
    expect(screen.getByText(/use the same column/)).toBeTruthy();
  });

  it('saves nothing until the market is said, then saves the codes on it', async () => {
    await match();
    press(/^save/i);
    expect(sent).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Correct BHP' })).toBeNull();
    press('ASX');
    expect(screen.getByText('BHP.AX')).toBeTruthy();
    press(/^save/i);
    await screen.findByText('Saved 2 names.');
    expect(sent[0].holdings.map((row) => row.symbol)).toEqual(['BHP.AX', 'CSL.AX']);
  });

  it('keeps a share unticked when the market is said, and asks only while a share needs it', async () => {
    await match();
    fireEvent.click(screen.getByRole('checkbox', { name: /CSL/ }));
    press('ASX');
    expect((screen.getByRole('checkbox', { name: /CSL\.AX/ }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByRole('checkbox', { name: /BHP\.AX/ }) as HTMLInputElement).checked).toBe(true);
    cleanup();
    await match();
    press('Clear all');
    expect(screen.queryByText('Which market are these codes on?')).toBeNull();
  });

  it('goes back to the columns with the last choices still made', async () => {
    await match();
    press('Change the columns');
    expect((screen.getByLabelText('Number of shares') as HTMLSelectElement).value).toBe('2');
  });

  it('corrects a row before saving, and marks what is wrong with it', async () => {
    await match();
    press('ASX');
    press('Correct BHP.AX');
    press(/^save/i);
    expect(sent).toEqual([]);
    const box = within(screen.getByRole('group', { name: 'Correct BHP.AX' }));
    fireEvent.change(box.getByLabelText('Number of shares'), { target: { value: '0' } });
    fireEvent.click(box.getByRole('button', { name: 'Use these' }));
    expect(box.getByRole('alert').textContent).toMatch(/more than 0/);
    fireEvent.change(box.getByLabelText('Number of shares'), { target: { value: '80' } });
    fireEvent.change(box.getByLabelText('Share code'), { target: { value: 'bhp' } });
    fireEvent.click(box.getByRole('button', { name: 'Use these' }));
    expect(screen.getByText('Corrected by you')).toBeTruthy();
    press(/^save/i);
    await screen.findByText('Saved 2 names.');
    expect(sent[0].holdings[0]).toMatchObject({ symbol: 'BHP', quantity: 80, averageBuyPrice: 45, purchaseDate: '2026-02-03' });
  });

  it('leaves a row as it was when a correction is dropped', async () => {
    await match();
    press('ASX');
    press('Correct CSL.AX');
    fireEvent.change(screen.getByLabelText('Number of shares'), { target: { value: '9' } });
    press('Leave as it was');
    expect(screen.getByText(/^5 at/)).toBeTruthy();
    expect(screen.queryByText('Corrected by you')).toBeNull();
  });
});
