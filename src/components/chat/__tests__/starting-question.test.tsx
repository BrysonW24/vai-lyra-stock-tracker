// @vitest-environment jsdom
/**
 * A screen can open Ask with a question to start from ("Ask Lyra about inflation" on an economy
 * figure). The question goes in the box for the reader to send or change: nothing is sent for them. It never
 * replaces what they typed, and left as it was it goes when the chat closes.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ChatWidget } from '@/components/chat/ChatWidget';
import { DualLauncher } from '@/components/DualLauncher';
import { openLauncher } from '@/lib/launcher-events';

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/economy/cpi',
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {} }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function boot() {
  const fetcher = vi.fn(async () => Response.json({ freeAvailable: true, authenticated: true }));
  Element.prototype.scrollTo = () => {};
  Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

const QUESTION = 'What is the latest on inflation in Australia?';
const DRAFT = 'How far is NVDA from its low?';
/** The box is drawn once Ask has read who answers, each time it opens. */
const box = () => screen.findByLabelText<HTMLTextAreaElement>('Message to Lyra');

it('puts the starting question in the box and sends nothing', async () => {
  const fetcher = boot();
  render(<ChatWidget open question={QUESTION} onClose={() => {}} />);
  expect(await screen.findByDisplayValue(QUESTION)).toBeTruthy();
  // Only the status read: no question went to the model.
  expect(fetcher.mock.calls.map((call: unknown[]) => call[0]).every((url) => url === '/api/ai/status')).toBe(true);
});

it('opens Ask from the launcher event with the question it carries', async () => {
  boot();
  render(<DualLauncher />);
  act(() => openLauncher('chat', QUESTION));
  expect(await screen.findByDisplayValue(QUESTION)).toBeTruthy();
});

it('clears a question left as it was when the chat closes, so opening Ask from elsewhere starts empty', async () => {
  boot();
  const { rerender } = render(<ChatWidget open question={QUESTION} onClose={() => {}} />);
  await screen.findByDisplayValue(QUESTION);
  rerender(<ChatWidget open={false} onClose={() => {}} />);
  rerender(<ChatWidget open onClose={() => {}} />);
  expect((await box()).value).toBe('');
});

it('keeps what the reader typed, whether they changed the question or had a draft before it', async () => {
  boot();
  const { rerender } = render(<ChatWidget open question={QUESTION} onClose={() => {}} />);
  await screen.findByDisplayValue(QUESTION);
  fireEvent.change(await box(), { target: { value: DRAFT } });
  rerender(<ChatWidget open={false} onClose={() => {}} />);
  rerender(<ChatWidget open question={QUESTION} onClose={() => {}} />);
  expect((await box()).value).toBe(DRAFT);
});
