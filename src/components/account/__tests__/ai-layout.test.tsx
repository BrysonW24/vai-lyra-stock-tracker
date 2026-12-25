// @vitest-environment jsdom
/**
 * AI settings as account-ai-v3.html draws them: On or Off first and true in every state, what AI does as
 * three pictures, the confirm-to-act switch, and the reader's own key in a sheet that keeps nothing until
 * Save.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';
import { DEFAULT_AI, loadAgent, loadAi, saveAi } from '@/lib/account';
import { AiSettings } from '../AiSettings';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

const FREE = { ok: true, hostedAvailable: false, freeAvailable: true, authenticated: false };
const NONE = { ok: true, hostedAvailable: false, freeAvailable: false, authenticated: false };
const HOUSE = { ok: true, hostedAvailable: true, freeAvailable: false, authenticated: true, aiIncluded: true, hostedOpenAi: true, sharedGoogle: false, openFirst: false };

beforeEach(() => {
  installMemoryStorage();
  window.location.hash = '';
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.location.hash = '';
});

const page = async (status: object | null) => {
  vi.stubGlobal('fetch', vi.fn(async () => (status ? Response.json(status) : new Response('', { status: 503 }))));
  const view = render(<AiSettings />);
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  return view;
};
const answer = () => screen.getByRole('region', { name: 'AI' });
const openKey = () => {
  fireEvent.click(screen.getByRole('button', { name: /^Choose a different AI/ }));
  return within(screen.getByRole('dialog', { name: 'Use your own key' }));
};

describe('AI, On or Off', () => {
  it('is On with the free models, and says what AI does as three pictures', async () => {
    await page(FREE);
    expect(within(answer()).getByText('On')).toBeTruthy();
    expect(within(answer()).getByText('A key of your own is optional.')).toBeTruthy();
    const steps = within(within(answer()).getByRole('list', { name: 'What AI does in Lyra' })).getAllByRole('listitem');
    expect(steps.map((step) => step.textContent)).toEqual(['Maths scores', 'AI explains', 'You decide']);
    expect(screen.queryByRole('button', { name: 'Add your key' })).toBeNull();
  });

  it('is On with the house key', async () => {
    await page(HOUSE);
    expect(within(answer()).getByText('On')).toBeTruthy();
    expect(within(answer()).getByText('No key needed.')).toBeTruthy();
  });

  it('is Off when the house key is for a different model from the one this reader picked', async () => {
    saveAi({ ...DEFAULT_AI, provider: 'anthropic', mode: 'byo', apiKey: '' });
    await page(HOUSE);
    expect(within(answer()).getByText('Off')).toBeTruthy();
    expect(answer().textContent).not.toContain('No key needed');
  });

  it('is Off for Gemini with no key when only the house Google key is there, since Ask leaves that one out', async () => {
    saveAi({ ...DEFAULT_AI, provider: 'google', mode: 'free', apiKey: '' });
    await page({ ...HOUSE, sharedGoogle: true });
    expect(within(answer()).getByText('Off')).toBeTruthy();
    expect(answer().textContent).not.toContain('No key needed');
  });

  it('is Off when nothing answers, with adding a key as the one main button', async () => {
    await page(NONE);
    expect(within(answer()).getByText('Off')).toBeTruthy();
    expect(within(answer()).getByText('Add your own key below to turn it on.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add your key' }));
    expect(screen.getByRole('dialog', { name: 'Use your own key' })).toBeTruthy();
  });

  it('is On with the reader\'s own saved key, whatever the site can say, and never from a key only typed', async () => {
    await page(NONE);
    const sheet = openKey();
    fireEvent.change(sheet.getByLabelText('API key'), { target: { value: 'made-up-key' } });
    expect(within(answer()).getByText('Off')).toBeTruthy();
    fireEvent.click(sheet.getByRole('button', { name: 'Save AI settings' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(answer()).getByText('On')).toBeTruthy();
    expect(within(answer()).getByText('Your own key answers.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Choose a different AI/ }).textContent).toContain('Your key');
    expect(loadAi().apiKey).toBe('made-up-key');
    cleanup();
    await page(null);
    expect(within(answer()).getByText('On')).toBeTruthy();
    expect(screen.queryByText('Lyra could not check who answers just now.')).toBeNull();
  });

  it('says neither On nor Off when who answers could not be checked, and keeps the settings working', async () => {
    await page(null);
    expect(screen.getByText('Lyra could not check who answers just now.')).toBeTruthy();
    expect(within(answer()).queryByText(/^(On|Off)$/)).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Let Lyra suggest actions' }));
    expect(loadAgent().actionsEnabled).toBe(true);
    // It does not guess who answers without a key either.
    expect(openKey().queryByText('Who answers without a key')).toBeNull();
  });
});

describe('AI, each company with its own mark', () => {
  /** The marks drawn in a part of the page, by file. A company with no file draws letters and no picture. */
  const marks = (part: HTMLElement) => [...part.querySelectorAll('[data-logo]')].map((box) => box.querySelector('img')?.getAttribute('src') ?? `letters ${(box as HTMLElement).dataset.letters}`);

  it('names who runs the free models, with both marks', async () => {
    await page(FREE);
    expect(answer().textContent).toContain('Free, run by Cloudflare or Groq');
    expect(marks(answer())).toEqual(['/landing/ai/cloudflare.png', '/landing/ai/groq.png']);
  });

  it('names OpenAI for the house key, and nobody when nothing answers', async () => {
    await page(HOUSE);
    expect(answer().textContent).toContain('Answers come from OpenAI');
    expect(marks(answer())).toEqual(['/landing/ai/openai.png']);
    cleanup();
    await page(NONE);
    expect(marks(answer())).toEqual([]);
    cleanup();
    await page(null);
    expect(marks(answer())).toEqual([]);
  });

  it('puts the mark of the company the key is with on the card and on the key row', async () => {
    saveAi({ ...DEFAULT_AI, provider: 'google', mode: 'byo', apiKey: 'made-up-key' });
    await page(FREE);
    expect(marks(answer())).toEqual(['/landing/ai/gemini.png']);
    const row = screen.getByRole('button', { name: /^Choose a different AI/ });
    expect(row.textContent).toContain('Your key is with Gemini');
    expect(marks(row)).toEqual(['/landing/ai/gemini.png']);
  });

  it('draws a mark beside every company to pick, and letters for the one Lyra holds no mark for', async () => {
    await page(FREE);
    const sheet = openKey();
    const picks = sheet.getAllByRole('radio').map((radio) => [radio.getAttribute('value'), marks(radio.closest('label') as HTMLElement)[0]]);
    expect(Object.fromEntries(picks)).toEqual({
      openai: '/landing/ai/openai.png',
      google: '/landing/ai/gemini.png',
      openrouter: '/landing/ai/openrouter.png',
      anthropic: '/landing/ai/claude.png',
      xai: 'letters XA',
    });
  });

  it('says a free model answers with no key only for a company where that is so', async () => {
    const line = 'With no key, a free open model answers.';
    await page({ ...HOUSE, freeAvailable: true });
    const sheet = openKey();
    expect(sheet.queryByText(line)).toBeNull();
    fireEvent.click(sheet.getByRole('radio', { name: 'Claude' }));
    expect(sheet.getByText(line)).toBeTruthy();
  });
});

describe('AI, one tap down', () => {
  it('keeps the switch, and opens the practice account from a row', async () => {
    await page(FREE);
    fireEvent.click(screen.getByRole('switch', { name: 'Let Lyra suggest actions' }));
    expect(loadAgent().actionsEnabled).toBe(true);
    expect(screen.getByRole('link', { name: /How Lyra's AI works/ }).getAttribute('href')).toBe('/transparency');
    expect(screen.getByRole('link', { name: /Practice account/ }).getAttribute('href')).toBe('/paper-bot');
  });

  it('explains suggested actions in three steps, with the full words behind More', async () => {
    await page(FREE);
    fireEvent.click(screen.getByRole('button', { name: 'How suggested actions work' }));
    const sheet = within(screen.getByRole('dialog', { name: 'How suggested actions work' }));
    expect(sheet.getAllByRole('listitem').map((step) => step.textContent)).toEqual([
      '1Lyra suggests an action, as a card',
      '2The card shows what would change',
      '3Nothing happens until you confirm',
    ]);
    fireEvent.click(sheet.getByRole('button', { name: 'More' }));
    expect(sheet.getByText('Lyra never changes your data on its own, and never trades.')).toBeTruthy();
    expect(sheet.getByText("You can undo what you confirm, unless you've since changed that holding too much to put it back.")).toBeTruthy();
  });

  it('keeps nothing until Save: another model picked and then closed leaves the saved key alone', async () => {
    saveAi({ ...DEFAULT_AI, provider: 'xai', mode: 'byo', apiKey: 'made-up-key' });
    await page(FREE);
    const sheet = openKey();
    fireEvent.click(sheet.getByRole('radio', { name: 'Claude' }));
    // One company's key is never offered to another.
    expect((sheet.getByLabelText('API key') as HTMLInputElement).value).toBe('');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(loadAi()).toMatchObject({ provider: 'xai', apiKey: 'made-up-key' });
  });

  it('says a key was not saved, that nothing changed, and offers to try again', async () => {
    await page(FREE);
    const sheet = openKey();
    fireEvent.change(sheet.getByLabelText('API key'), { target: { value: 'made-up-key' } });
    const refuse = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => { throw new Error('full'); });
    fireEvent.click(sheet.getByRole('button', { name: 'Save AI settings' }));
    expect(sheet.getByRole('alert').textContent).toContain('Not saved');
    expect(sheet.getByText('Nothing was changed.')).toBeTruthy();
    expect((sheet.getByLabelText('API key') as HTMLInputElement).value).toBe('made-up-key');
    refuse.mockRestore();
    fireEvent.click(sheet.getByRole('button', { name: 'Try again' }));
    expect(loadAi().apiKey).toBe('made-up-key');
  });

  it('removes a saved key, and leaves the model as it was', async () => {
    saveAi({ ...DEFAULT_AI, provider: 'xai', mode: 'byo', apiKey: 'made-up-key' });
    await page(NONE);
    fireEvent.click(openKey().getByRole('button', { name: 'Remove key' }));
    expect(loadAi()).toMatchObject({ provider: 'xai', apiKey: '' });
    expect(within(answer()).getByText('Off')).toBeTruthy();
    expect(screen.getByText('Your key was removed from this browser.')).toBeTruthy();
  });

  it('opens the key sheet from a #own-key link, once', async () => {
    window.location.hash = '#own-key';
    await page(HOUSE);
    expect(screen.getByRole('dialog', { name: 'Use your own key' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
