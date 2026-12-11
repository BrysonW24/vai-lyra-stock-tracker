// @vitest-environment jsdom
/** Row 482 (V9-S061): /account/ai draws nothing about who answers until /api/ai/status has, and on the free model says a key is optional. */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountSettings } from '@/components/AccountSettings';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const FREE = { ok: true, hostedAvailable: false, freeAvailable: true, authenticated: false, answersFrom: 'free', trialDaysLeft: 0 };

describe('the AI settings never contradict themselves', () => {
  it('before the status is known it says nothing about hosting, then says the free model needs no key', async () => {
    let answer: (r: Response) => void = () => {};
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((res) => { answer = res; })));
    render(<AccountSettings section="ai" />);
    const text = () => document.body.textContent ?? '';
    expect(text()).not.toMatch(/No hosted model on this deployment/);
    expect(text()).not.toMatch(/free open-source model/);
    expect(screen.queryByTestId('ai-plain-line')).toBeNull();

    await act(async () => {
      answer(Response.json(FREE));
    });
    const line = (await screen.findByTestId('ai-plain-line')).textContent ?? '';
    expect(line).toMatch(/A key of your own is optional/);
    expect(line).not.toMatch(/Add your own key below to turn it on/);
    expect(text()).toMatch(/free open-source model - nothing to set up/);
    expect(text()).not.toMatch(/No hosted model on this deployment/);
    expect(text()).not.toMatch(/Add your own key below to use a model/);
  });

  it('a deployment with no free model and no hosted key still says a key is needed once the status says so', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true, hostedAvailable: false, freeAvailable: false, authenticated: false, answersFrom: 'none', trialDaysLeft: 0 })));
    render(<AccountSettings section="ai" />);
    expect((await screen.findByTestId('ai-plain-line')).textContent).toMatch(/Add your own key below to turn it on/);
  });
});
