// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const save = vi.fn(() => Promise.resolve(new Response('{}')));
vi.mock('@/lib/account-save', () => ({ accountSave: (...args: unknown[]) => (save as (...a: unknown[]) => Promise<Response>)(...args) }));

import { captureInteraction } from '../capture';

beforeEach(() => save.mockClear());
afterEach(() => window.localStorage.clear());

describe('interaction capture (row 513)', () => {
  it('sends nothing from a browser with no stored session', () => {
    captureInteraction({ eventType: 'ticker_open', entityType: 'ticker', entityId: 'SO-1' });
    expect(save).not.toHaveBeenCalled();
  });

  it('sends once for a browser holding a session, however often the page asks', () => {
    window.localStorage.setItem('sb-abc-auth-token', '{"access_token":"t"}');
    captureInteraction({ eventType: 'ticker_open', entityType: 'ticker', entityId: 'IN-1' });
    captureInteraction({ eventType: 'ticker_open', entityType: 'ticker', entityId: 'IN-1' });
    expect(save).toHaveBeenCalledTimes(1);
  });
});
