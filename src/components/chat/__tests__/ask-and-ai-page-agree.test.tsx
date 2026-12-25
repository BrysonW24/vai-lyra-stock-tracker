// @vitest-environment jsdom
/**
 * The AI page says who answers, and Ask is what sends the question. For Gemini and Llama, with and without
 * a key, each choice is made on the page and then a question is asked, so the two can never drift apart:
 * what the page said is held against what Ask said and what it sent.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';
import { AiSettings } from '@/components/account/AiSettings';
import { ChatWidget } from '@/components/chat/ChatWidget';
import { DEFAULT_AI, saveAi } from '@/lib/account';

vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => false,
  createSupabaseBrowserClient: () => null,
}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/trades',
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {} }),
}));

type Sent = { ai: { mode: string; provider: string; apiKey: string } };
let sent: Sent[];

beforeEach(() => {
  installMemoryStorage();
  window.location.hash = '';
  Element.prototype.scrollTo = () => {};
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  sent = [];
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const site = (freeAvailable: boolean) =>
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/ai/status') return Response.json({ freeAvailable, hostedAvailable: false, authenticated: false });
    if (url === '/api/ai/chat') sent.push(JSON.parse(String(init?.body)) as Sent);
    return Response.json({ ok: true, text: 'Noted.' });
  }));

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

const openPage = async () => {
  render(<AiSettings />);
  await settle();
};
const card = () => screen.getByRole('region', { name: 'AI' }).textContent ?? '';

/** Ask one question, and say what Ask told the reader and what it sent. */
const ask = async () => {
  cleanup();
  const { container } = render(<ChatWidget open onClose={() => {}} />);
  // The box is there once the site has said who answers.
  await screen.findByPlaceholderText('Ask a question');
  await settle();
  const told = /A free open-source model answers/.test(container.textContent ?? '')
    ? 'free'
    : /Lyra can answer with figures from the scan/.test(container.textContent ?? '')
      ? 'none'
      : 'own';
  const box = screen.getByPlaceholderText('Ask a question');
  fireEvent.change(box, { target: { value: 'What does the scan show?' } });
  fireEvent.keyDown(box, { key: 'Enter' });
  await screen.findByText('Noted.');
  return { told, ai: sent.at(-1)?.ai };
};

describe.each(['google', 'openrouter'])('the AI page and Ask agree for %s', (provider) => {
  const choose = async (key: string) => {
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: /^Choose a different AI/ }));
    const sheet = within(screen.getByRole('dialog', { name: 'Use your own key' }));
    fireEvent.click(sheet.getAllByRole('radio').find((radio) => radio.getAttribute('value') === provider)!);
    if (key) fireEvent.change(sheet.getByLabelText('API key'), { target: { value: key } });
    fireEvent.click(sheet.getByRole('button', { name: 'Save AI settings' }));
  };

  it.each([true, false])('uses a key saved here, with the free models on: %s', async (free) => {
    site(free);
    await choose('made-up-key');
    expect(card()).toContain('On');
    expect(card()).toContain('Your own key answers.');
    const { told, ai } = await ask();
    expect(told).toBe('own');
    // The chat route leaves a key out in `free` mode, so the mode is part of using it.
    expect(ai).toMatchObject({ provider, apiKey: 'made-up-key' });
    expect(ai?.mode).not.toBe('free');
  });

  it('with no key, both say the free models answer', async () => {
    site(true);
    await choose('');
    expect(card()).toContain('A key of your own is optional.');
    expect(await ask()).toMatchObject({ told: 'free', ai: { provider, mode: 'free', apiKey: '' } });
  });

  it('with no key and no free models, both say nothing answers', async () => {
    site(false);
    await choose('');
    expect(card()).toContain('Off');
    expect((await ask()).told).toBe('none');
  });

  it.each([[true, 'On', 'free'], [false, 'Off', 'none']] as const)('a key saved the old way is not called used, free models on: %s', async (free, word, answers) => {
    site(free);
    saveAi({ ...DEFAULT_AI, provider: provider as 'google' | 'openrouter', mode: 'free', apiKey: 'made-up-key' });
    await openPage();
    expect(card()).toContain(word);
    expect(card()).toContain('Ask is not using your saved key.');
    expect(card()).not.toContain('Your own key answers.');
    expect(await ask()).toMatchObject({ told: answers, ai: { apiKey: '' } });

    // One save turns it on, in both places.
    cleanup();
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: 'Use your key' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Use your own key' })).getByRole('button', { name: 'Save AI settings' }));
    expect(card()).toContain('Your own key answers.');
    expect(await ask()).toMatchObject({ told: 'own', ai: { apiKey: 'made-up-key' } });
  });
});
