// @vitest-environment jsdom
/** A finding's status: sent with an account; without one nothing is sent and the drawer says so. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({ account: false }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => hoisted.account,
}));

import { InvestigationDrawerStack } from '@/components/findings/InvestigationDrawerStack';
import { DEMO_FINDINGS } from '@/lib/findings/demo-findings';

const finding = DEMO_FINDINGS[0]!;
let writes: string[] = [];
const saved = vi.fn();
const nothing = () => {};

const dismiss = () => {
  render(
    <InvestigationDrawerStack finding={finding} stack={[{ type: 'finding', id: finding.id }]} onPush={nothing} onBack={nothing} onClose={nothing} enableLifecycle onLifecycleChange={saved} />,
  );
  fireEvent.click(screen.getByText('Actions'));
  fireEvent.click(screen.getByText('Dismiss as noise'));
};

beforeEach(() => {
  writes = [];
  saved.mockClear();
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') writes.push(url);
    return new Response(JSON.stringify({ ok: true }));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a finding status', () => {
  it('is not sent without an account, and the drawer says it was not saved', async () => {
    hoisted.account = false;
    dismiss();
    expect(await screen.findByText('Solo has no account, so a status is not saved.')).toBeTruthy();
    expect(writes).not.toContain('/api/findings/lifecycle');
    expect(saved).not.toHaveBeenCalled();
  });

  it('is still sent and confirmed with an account', async () => {
    hoisted.account = true;
    dismiss();
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(writes).toContain('/api/findings/lifecycle');
  });
});
