// @vitest-environment jsdom
/** The Solo trade log says what leaves the browser, not that nothing does. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TradeLogView } from '@/components/trades/TradeLogView';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the Solo trade log', () => {
  it('says the log is on the device, and what is sent where', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ ok: true, demo: true, logs: [] }) }));
    render(<TradeLogView />);
    const note = (await screen.findByText(/Solo mode/)).textContent ?? '';
    expect(note).toContain('your trade log is saved on this device; there is no account.');
    expect(note).toContain("To price a trade, Lyra's server is sent the ticker.");
    expect(note).toContain("A trade you log in the chat is sent to Lyra's server, where code tries to read it.");
    expect(note).toContain('If it can, the trade goes to an AI model only if you use your own key or turn on Include my book.');
    expect(note).toContain('Anything else you type in the chat, including a trade the code cannot read, is a message to the AI.');
    expect(note).not.toContain('nothing leaves');
  });
});
