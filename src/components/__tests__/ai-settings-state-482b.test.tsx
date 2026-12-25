// @vitest-environment jsdom
/** Row 482 (V9-S061): /account/ai draws nothing about who answers until /api/ai/status has, and on the free model says a key is optional. */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountSettings } from '@/components/AccountSettings';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

const auth = vi.hoisted(() => ({
  configured: vi.fn(() => false),
  getSession: vi.fn(),
}));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: auth.configured,
  createSupabaseBrowserClient: () => ({ auth: { getSession: auth.getSession } }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

beforeEach(() => {
  installMemoryStorage();
  auth.configured.mockReturnValue(false);
  auth.getSession.mockReset();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const FREE = { ok: true, hostedAvailable: false, freeAvailable: true, authenticated: false, answersFrom: 'free' };

describe('the AI settings never contradict themselves', () => {
  it('before the status is known it says nothing about hosting, then says the free model needs no key', async () => {
    let answer: (r: Response) => void = () => {};
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((res) => { answer = res; })));
    render(<AccountSettings section="ai" />);
    const text = () => document.body.textContent ?? '';
    expect(text()).not.toMatch(/No hosted model on this deployment/);
    expect(text()).not.toMatch(/free open-source model/);
    expect(text()).not.toMatch(/Lyra explains in plain English/);
    // The card that says On or Off is not drawn yet. The key row's own Off is about the reader's key.
    expect(screen.queryByRole('region', { name: 'AI' })).toBeNull();

    await act(async () => {
      answer(Response.json(FREE));
    });
    expect(await screen.findByText('A key of your own is optional.')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'AI' })).getByText('On')).toBeTruthy();
    expect(text()).not.toMatch(/Add your own key below to turn it on/);
    // Who answers without a key is said in the key sheet.
    fireEvent.click(screen.getByRole('button', { name: /^Choose a different AI/ }));
    expect(text()).toMatch(/Free by default: an open-source model/);
    expect(text()).not.toMatch(/No hosted model on this deployment/);
    expect(text()).not.toMatch(/Add your own key below to use a model/);
  });

  it('a deployment with no free model and no hosted key still says a key is needed once the status says so', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true, hostedAvailable: false, freeAvailable: false, authenticated: false, answersFrom: 'none', trialDaysLeft: 0 })));
    render(<AccountSettings section="ai" />);
    expect(await screen.findByText('Add your own key below to turn it on.')).toBeTruthy();
  });
});

describe('AI settings with hosted sign-in (V4-071)', () => {
  it('hides account controls until session checks finish and offers sign-in to a guest', async () => {
    auth.configured.mockReturnValue(true);
    let complete: (session: { data: { session: null } }) => void = () => {};
    auth.getSession.mockReturnValue(new Promise((resolve) => { complete = resolve; }));
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(FREE)));
    render(<AccountSettings section="ai" />);
    expect(screen.getByRole('status').textContent).toBe('Checking your sign-in…');
    expect(screen.queryByLabelText('Model')).toBeNull();

    await act(async () => { complete({ data: { session: null } }); });
    const signIn = await screen.findByRole('link', { name: 'Sign in' });
    expect(signIn.getAttribute('href')).toBe('/auth/login');
    expect(signIn.className).toContain('min-h-11');
    expect(screen.queryByLabelText('Model')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save AI settings' })).toBeNull();
    expect(screen.queryByText('Let Lyra suggest actions')).toBeNull();
  });

  it('keeps the same controls after a session is confirmed', async () => {
    auth.configured.mockReturnValue(true);
    auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'reader' } } } });
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(FREE)));
    render(<AccountSettings section="ai" />);
    expect(await screen.findByText('Let Lyra suggest actions')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Choose a different AI/ }));
    expect(screen.getByLabelText('Model')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save AI settings' })).toBeTruthy();
  });
});
