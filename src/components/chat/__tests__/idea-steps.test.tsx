// @vitest-environment jsdom
/** The steps under an answer about one name: the pretend trade first, then the reader's own trade, then its page. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ChatWidget } from '@/components/chat/ChatWidget';

vi.mock('@/lib/supabase/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/supabase/client')>()), isSupabaseConfigured: () => true }));
vi.mock('next/navigation', () => ({ usePathname: () => '/' }));

const REPLY = {
  ok: true, text: 'Lyra is research only.', said: 'Lyra is research only, with the lines.',
  idea: {
    symbol: 'NVDA', company: 'NVIDIA', price: 'US$182.40', move: { text: '+1.8% today', tone: 'up' },
    groups: [{ label: 'For', lines: [{ fact: 'Volume 2.1 times its 20-day average', source: "Lyra's scan, Wed 23 Dec" }] }, { label: 'Against', lines: [{ fact: 'It made a loss last year', source: 'Annual report' }] }],
    others: { symbols: ['AAA', 'BBB'], name: '3 more to watch', names: 'AAA, BBB and 1 more' },
    note: ['Not checked: news.'],
  },
  suggestions: [], tryStep: { symbol: 'NVDA', label: 'Try it with pretend money' }, logStep: { symbol: 'NVDA', company: 'NVIDIA', score: 80 }, goStep: { label: 'Open NVDA', href: '/tickers/NVDA' },
};
let sent: { url: string; body: string }[] = [];

beforeEach(async () => {
  sent = [];
  Element.prototype.scrollTo = (() => {}) as typeof Element.prototype.scrollTo;
  Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable: true, authenticated: true });
    if (init?.method === 'POST') sent.push({ url, body: String(init.body) });
    return Response.json(url === '/api/ai/chat' ? REPLY : { ok: false, reason: 'No price just now.' });
  }));
  render(<ChatWidget open onClose={() => {}} />);
  await screen.findByPlaceholderText('Ask a question');
  const box = screen.getByLabelText('Message to Lyra');
  fireEvent.change(box, { target: { value: 'Should I buy NVDA?' } });
  fireEvent.keyDown(box, { key: 'Enter' });
  await screen.findByText('It made a loss last year');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const steps = () => within(screen.getByRole('list', { name: 'Next steps' })).getAllByRole('listitem').map((step) => step.textContent);

it('are in that order, under the evidence and its one line on the score', () => {
  expect(steps()).toEqual(['Try it with pretend money', 'Log a trade I made', 'Open NVDA']);
  expect(within(screen.getByRole('list', { name: 'For' })).getByText("Lyra's scan, Wed 23 Dec")).toBeTruthy();
  expect(screen.getByRole('link', { name: '3 more to watch AAA, BBB and 1 more' }).getAttribute('href')).toBe('/radar');
  expect(screen.getByText('Not checked: news.')).toBeTruthy();
  expect(document.querySelectorAll('[data-score-label]')).toHaveLength(1);
});

it('open the pretend trade over Ask, which only asks for a price', async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Try it with pretend money' }));
  expect(await screen.findByRole('dialog', { name: 'Try it with pretend money' })).toBeTruthy();
  await waitFor(() => expect(sent.at(-1)?.url).toBe('/api/trading/paper-try'));
  expect(JSON.parse(sent.at(-1)!.body)).toEqual({ action: 'offer', symbol: 'NVDA' });
  fireEvent.keyDown(document, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Try it with pretend money' })).toBeNull());
  expect(screen.getByText('It made a loss last year')).toBeTruthy();
});

it('open a card with empty boxes for the reader\'s own trade, and save nothing', async () => {
  const before = sent.length;
  fireEvent.click(screen.getByRole('button', { name: 'Log a trade I made' }));
  expect(await screen.findByText(/I can log a trade you have made in NVDA\./)).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Confirm' }).disabled).toBe(true);
  expect(steps()).toEqual(['Try it with pretend money', 'Open NVDA']);
  expect(sent).toHaveLength(before);
});
