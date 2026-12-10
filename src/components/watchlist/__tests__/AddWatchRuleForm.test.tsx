// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';

vi.mock('@/lib/account-save', () => ({ accountSave: async () => Response.json({ ok: false, demo: true }) }));
vi.mock('@/lib/local-watchlist', () => ({ addLocalWatchItem: () => true }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(cleanup);

describe('watch rule form width', () => {
  // The two threshold fields share a row in a 360px column. An input keeps its built-in width
  // unless told otherwise, which pushed "Signal score" past the edge of the screen at 1280.
  it.each(['targetPrice', 'targetSignalScore'])('%s can shrink to its column', (name) => {
    const { container } = render(<AddWatchRuleForm />);
    const classes = container.querySelector(`input[name="${name}"]`)!.classList;
    expect(classes.contains('w-full')).toBe(true);
    expect(classes.contains('min-w-0')).toBe(true);
  });
});

describe('the add message on Solo (row 332)', () => {
  const add = async (symbol: string) => {
    const { container } = render(<AddWatchRuleForm />);
    fireEvent.change(container.querySelector('input[name="symbol"]')!, { target: { name: 'symbol', value: symbol } });
    fireEvent.submit(container.querySelector('form')!);
    return container;
  };

  it('says a name outside the scan is not scored, in the message at the moment it is added', async () => {
    const container = await add('COST');
    await waitFor(() => expect(container.textContent).toContain('Watching COST - saved on this device. Not scored on Solo.'));
  });

  it('adds nothing about scoring for a name Lyra scans', async () => {
    const container = await add('NVDA');
    await waitFor(() => expect(container.textContent).toContain('Watching NVDA - saved on this device.'));
    expect(container.textContent).not.toContain('Not scored on Solo');
  });
});
