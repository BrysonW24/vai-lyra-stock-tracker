// @vitest-environment jsdom
/** Audit V4-107 (row 449): a ticker that is not a ticker is refused in words under its box, and nothing is saved. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
const save = vi.hoisted(() => vi.fn());
vi.mock('@/lib/account-save', () => ({ accountSave: save }));

import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';

afterEach(() => {
  cleanup();
  save.mockReset();
});

const submit = (symbol: string) => {
  const { container } = render(<AddWatchRuleForm />);
  fireEvent.change(container.querySelector('input[name="symbol"]')!, { target: { value: symbol } });
  fireEvent.submit(container.querySelector('form')!);
};

describe('watch rule ticker', () => {
  it.each(['', 'NV DA', '$$$', 'WAYTOOLONGNAME'])('refuses %j with a sentence and saves nothing', (symbol) => {
    submit(symbol);
    expect(screen.getByRole('alert').textContent).toMatch(/Type a ticker/);
    expect(save).not.toHaveBeenCalled();
  });

  it.each(['AMD', 'BHP.AX', 'BRK-B'])('lets %s through to the save', (symbol) => {
    save.mockResolvedValue({ json: async () => ({ ok: false, demo: true }) });
    submit(symbol);
    expect(screen.queryByText(/Type a ticker/)).toBeNull();
    expect(save).toHaveBeenCalled();
  });
});
