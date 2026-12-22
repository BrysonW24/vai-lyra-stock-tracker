// @vitest-environment jsdom
/**
 * Row 583, the import button: Save sat disabled with no words when no holding was ticked. It now
 * says what to do, tied to the button, stays in the tab order (aria-disabled) and sends nothing
 * until a holding is ticked again.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));

import { ImportHoldings } from '@/components/portfolio/ImportHoldings';

const FILE = ['Date,Reference,Type,Code,Quantity,Unit Price,Brokerage', '06/03/2026,N3,B,BHP,4,45,10'].join('\n');
const fetchSpy = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }));

beforeEach(() => {
  installMemoryStorage();
  fetchSpy.mockClear();
  vi.stubGlobal('fetch', fetchSpy);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('import Save says what it waits for (row 583)', () => {
  it('asks for a ticked holding, sends nothing, and drops the words once one is ticked', async () => {
    render(<ImportHoldings held={[]} />);
    fireEvent.change(screen.getByLabelText(/choose a file/i), {
      target: { files: [{ name: 'trades.csv', size: FILE.length, text: async () => FILE }] },
    });
    const holding = await screen.findByRole('checkbox', { name: /BHP/ });
    fireEvent.click(holding);

    const save = screen.getByRole('button', { name: /^save/i });
    expect(save.matches(':disabled')).toBe(false);
    expect(save.getAttribute('aria-disabled')).toBe('true');
    const why = screen.getByText('Tick at least one holding above to save it.');
    expect(save.getAttribute('aria-describedby')).toBe(why.id);
    save.focus();
    expect(document.activeElement).toBe(save);
    fireEvent.click(save);
    expect(fetchSpy).not.toHaveBeenCalledWith('/api/portfolio/import', expect.anything());

    fireEvent.click(holding);
    expect(save.getAttribute('aria-disabled')).toBe('false');
    expect(save.getAttribute('aria-describedby')).toBeNull();
    expect(screen.queryByText('Tick at least one holding above to save it.')).toBeNull();
  });
});
