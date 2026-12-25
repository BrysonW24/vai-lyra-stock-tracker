// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PaperBotView } from '../PaperBotView';

vi.mock('@/lib/use-universe-search', () => ({ useUniverseSearch: () => [] }));
const lookup = vi.hoisted(() => vi.fn());
vi.mock('@/lib/request-quote', () => ({ requestTickerLookup: lookup }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  lookup.mockReset();
});

it('keeps invalid share text, blocks proposals, and sends the corrected whole quantity', async () => {
  const fetchStub = vi.fn(async (...[url]: [string, RequestInit?]) => {
    if (url !== '/api/trading/paper-bot') return new Response(null, { status: 404 });
    return Response.json({ ok: false, reason: 'test fixture' });
  });
  vi.stubGlobal('fetch', fetchStub);
  render(<PaperBotView />);
  fireEvent.click(screen.getByRole('button', { name: 'Propose a practice trade' }));
  const shares = screen.getByRole<HTMLInputElement>('textbox', { name: 'Shares' });
  const propose = screen.getByRole<HTMLButtonElement>('button', { name: 'Review practice trade' });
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

it('dates the looked-up price in the order preview, never a bare price', async () => {
  // Monday 21 Dec, 1:50pm Sydney: the newest price is Friday's close.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-21T02:50:00Z'));
  lookup.mockResolvedValue({ json: async () => ({ valid: true, symbol: 'NVDA', name: 'NVIDIA', price: 141.22, currency: 'USD', changePercent: null, asOf: '2026-12-18T21:00:00Z' }) });
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
  render(<PaperBotView />);
  fireEvent.click(screen.getByRole('button', { name: 'Propose a practice trade' }));
  await waitFor(() => expect(screen.getByText(/NVDA · NVIDIA · USD 141\.22/).textContent).toContain("at Friday's close"), { timeout: 3000 });
});

it.each([[0.72, '(+0.72%)'], [-0.72, '(-0.72%)']])('names the day of a half-day close and signs a move of %s', async (changePercent, words) => {
  // Friday 25 Dec, 9:30am Sydney: New York shut at 1pm on Thursday.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-24T22:30:00Z'));
  lookup.mockResolvedValue({ json: async () => ({ valid: true, symbol: 'NVDA', name: 'NVIDIA', price: 141.83, currency: 'USD', changePercent, asOf: '2026-12-24T18:00:00Z' }) });
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
  render(<PaperBotView />);
  fireEvent.click(screen.getByRole('button', { name: 'Propose a practice trade' }));
  await waitFor(() => expect(screen.getByText(/NVDA · NVIDIA · USD 141\.83/).textContent).toContain(`${words} at Thursday's close`), { timeout: 3000 });
});
