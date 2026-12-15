// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PaperBotView } from '../PaperBotView';

vi.mock('@/lib/use-universe-search', () => ({ useUniverseSearch: () => [] }));
vi.mock('@/lib/request-quote', () => ({ requestTickerLookup: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('keeps invalid share text, blocks proposals, and sends the corrected whole quantity', async () => {
  const fetchStub = vi.fn(async (...[url]: [string, RequestInit?]) => {
    if (url !== '/api/trading/paper-bot') return new Response(null, { status: 404 });
    return Response.json({ ok: false, reason: 'test fixture' });
  });
  vi.stubGlobal('fetch', fetchStub);
  render(<PaperBotView />);
  fireEvent.click(screen.getByRole('button', { name: 'Propose a paper trade' }));
  const shares = screen.getByRole<HTMLInputElement>('textbox', { name: 'Shares' });
  const propose = screen.getByRole<HTMLButtonElement>('button', { name: 'Review paper trade' });
  const proposals = () => fetchStub.mock.calls.filter(([url]) => url === '/api/trading/paper-bot');

  for (const input of ['', '0', '-1', '1.5', '2.', '1e', '9007199254740992']) {
    fireEvent.change(shares, { target: { value: input } });
    expect(shares.value).toBe(input);
    expect(screen.getByText('Enter a whole number of shares greater than zero.')).toBeTruthy();
    expect(propose.disabled).toBe(true);
    fireEvent.click(propose);
    expect(proposals()).toHaveLength(0);
  }

  fireEvent.change(shares, { target: { value: '3' } });
  expect(propose.disabled).toBe(false);
  fireEvent.click(propose);
  await waitFor(() => expect(proposals()).toHaveLength(1));
  expect(JSON.parse(String(proposals()[0]?.[1]?.body))).toMatchObject({ action: 'propose', quantity: 3 });
});
