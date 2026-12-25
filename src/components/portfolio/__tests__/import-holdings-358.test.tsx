// @vitest-environment jsdom
/** Board row 358 (audit V2-C52): the broker import screen takes a dropped file and carries the privacy, tax and pilot lines. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => false,
}));

import { ImportHoldings } from '@/components/portfolio/ImportHoldings';

const FILE = ['Date,Reference,Type,Code,Quantity,Unit Price,Brokerage', '03/02/2026,N1,B,CBA,10,100,10'].join('\n');
const file = (text: string) => ({ name: 'trades.csv', size: text.length, text: async () => text });

afterEach(cleanup);

describe('the broker import screen', () => {
  it('reads a file dropped on it, and says so while one is held over it', async () => {
    render(<ImportHoldings held={[]} />);
    const zone = document.querySelector('[data-dropzone]')!;
    fireEvent.dragOver(zone, { dataTransfer: { files: [] } });
    expect(zone.getAttribute('data-dragging')).toBe('true');
    fireEvent.drop(zone, { dataTransfer: { files: [file(FILE)] } });
    expect(zone.getAttribute('data-dragging')).toBe('false');
    await waitFor(() => expect(screen.getByText('CBA.AX')).toBeTruthy(), { timeout: 3000 });
  });

  it('a drag that leaves clears the highlight and a drop with no file reads nothing', () => {
    render(<ImportHoldings held={[]} />);
    const zone = document.querySelector('[data-dropzone]')!;
    fireEvent.dragOver(zone, { dataTransfer: { files: [] } });
    fireEvent.dragLeave(zone);
    expect(zone.getAttribute('data-dragging')).toBe('false');
    fireEvent.drop(zone, { dataTransfer: { files: [] } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('names what the choose button and the drop do', () => {
    render(<ImportHoldings held={[]} />);
    expect(screen.getByLabelText(/choose a file or drop it here/i)).toBeTruthy();
  });

  it('says where each broker keeps the file, one broker open at a time', () => {
    render(<ImportHoldings held={[]} />);
    const rows = [...document.querySelectorAll('details')];
    expect(rows.map((row) => row.querySelector('summary')!.textContent)).toEqual(['CommSec', 'Stake', 'Interactive Brokers']);
    expect(new Set(rows.map((row) => row.getAttribute('name')))).toEqual(new Set(['broker-steps']));
    expect(rows[0].textContent).toMatch(/Confirmations.*Download CSV/);
    expect(rows.every((row) => !row.open)).toBe(true);
  });

  it('has a privacy line, a tax line and the pilot line, and the privacy line is true to the code', () => {
    render(<ImportHoldings held={[]} />);
    const note = (kind: string) => document.querySelector(`[data-import-note="${kind}"]`)!.textContent!;
    expect(note('privacy')).toMatch(/read on this device/i);
    expect(note('privacy')).toMatch(/^.*When you press Save in an account, the names you tick are sent, with their sales in this file\.$/);
    expect(note('tax')).toMatch(/not tax advice/i);
    expect(note('tax')).toMatch(/broker's own statements/);
    expect(note('pilot')).toMatch(/in pilot/i);
  });
});
