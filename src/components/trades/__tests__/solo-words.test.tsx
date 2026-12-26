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
  it('says the log is on the device in one line, with what is sent where behind How it works', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ ok: true, demo: true, logs: [] }) }));
    const { container } = render(<TradeLogView />);
    const line = await screen.findByText(/Your trade log stays on this device/);
    expect(line.textContent).toBe("Your trade log stays on this device. What you type in chat goes to Lyra's server.");
    const more = container.querySelector('details[data-solo-more]')!;
    expect(more.querySelector('summary')!.textContent).toContain('Saved on this device. A record only, not a broker. How it works');
    const note = more.textContent ?? '';
    expect(note).toContain("To price a trade, Lyra's server is sent the ticker.");
    expect(note).toContain("A trade you log in the chat is sent to Lyra's server, where code tries to read it.");
    expect(note).toContain('If it can, the trade goes to an AI model only if you use your own key or turn on Include my portfolio.');
    expect(note).toContain('Anything else you type in the chat, including a trade the code cannot read, is a message to the AI.');
    expect(note).not.toContain('nothing leaves');
    expect(container.textContent).not.toContain('Solo mode');
  });

  it('shows the device log at once, without waiting on the server (V4-111)', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const { container } = render(<TradeLogView solo />);
    expect(fetch).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain('Loading your trade log');
    expect(container.textContent).toContain('Your trade log stays on this device');
  });
});
