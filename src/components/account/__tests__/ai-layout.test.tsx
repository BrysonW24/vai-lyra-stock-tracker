// @vitest-environment jsdom
/**
 * AI settings as account-ai.html lays them out: one card, who answers first, the confirm-to-act
 * switch, and the own-key form behind one "Advanced" row with the paper bot switch inside it.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';
import { loadAgent } from '@/lib/account';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const FREE = { ok: true, hostedAvailable: false, freeAvailable: true, authenticated: false, answersFrom: 'free' };

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(FREE)));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function page() {
  const { AccountSettings } = await import('@/components/AccountSettings');
  render(<AccountSettings section="ai" />);
  await screen.findByTestId('ai-plain-line');
}

describe('AI layout', () => {
  it('puts who answers, the actions switch and the own-key row in one card, one sentence to a line', async () => {
    await page();
    const card = screen.getByRole('region', { name: 'AI assistance' });
    const lines = [...screen.getByTestId('ai-plain-line').children].map((line) => line.textContent);
    expect(lines).toEqual(['Lyra explains in plain English.', 'A key of your own is optional.']);
    expect(within(card).getByRole('switch', { name: 'Let Lyra suggest actions' })).toBeTruthy();
    expect(within(card).getByText('Lyra never changes your data on its own, and never trades.')).toBeTruthy();
    expect(within(card).getByText("You can undo what you confirm, unless you've since changed that holding too much to put it back.")).toBeTruthy();
    const fold = card.querySelector('details#own-key') as HTMLDetailsElement;
    // What the switch does is one tap deeper, under its own row.
    expect(within(card).getByText('How suggested actions work')).toBeTruthy();
    expect(fold.querySelector('summary')?.textContent).toBe('AdvancedChoose a different AI or use your own key.');
    expect(within(fold).getByRole('button', { name: 'Save AI settings' })).toBeTruthy();
  });

  it('saves the confirm-to-act switch the way the tick box did, and opens the practice account from a row', async () => {
    await page();
    await act(async () => fireEvent.click(screen.getByRole('switch', { name: 'Let Lyra suggest actions' })));
    expect(loadAgent().actionsEnabled).toBe(true);
    // The bot switch is gone: no switch, nothing stored, nothing posted.
    expect(screen.queryByRole('switch', { name: 'Trading bot (paper)' })).toBeNull();
    expect(window.localStorage.getItem('lyra.interest.v1')).toBeNull();
    expect(screen.getByRole('link', { name: /Practice account/ }).getAttribute('href')).toBe('/paper-bot');
  });

  it('opens the Advanced fold when the page is reached by Home\'s #own-key link, hosted model or not', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true, hostedAvailable: true, freeAvailable: false, authenticated: true, answersFrom: 'hosted' })));
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    window.location.hash = '#own-key';
    await page();
    const fold = document.getElementById('own-key') as HTMLDetailsElement;
    expect(fold.open).toBe(true);
    // Let the one scroll frame run before the test ends.
    await act(async () => { await new Promise((resolve) => requestAnimationFrame(() => resolve(null))); });
    expect(scroll).toHaveBeenCalledTimes(1);
    // The reader closes the fold: nothing opens it or scrolls again.
    fold.open = false;
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
    expect(fold.open).toBe(false);
    expect(scroll).toHaveBeenCalledTimes(1);
    window.location.hash = '';
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it('on Solo with no model answering, starts with the own-key fold closed and at most one gradient button', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true, hostedAvailable: false, freeAvailable: false, authenticated: false })));
    await page();
    const fold = document.getElementById('own-key') as HTMLDetailsElement;
    expect(fold.open).toBe(false);
    fold.open = true;
    expect([...document.querySelectorAll('a,button')].filter((el) => el.className.includes('lyra-brand-gradient')).map((el) => el.textContent)).toEqual(['Save AI settings']);
  });
});
