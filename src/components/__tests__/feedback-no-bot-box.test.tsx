// @vitest-environment jsdom
/**
 * The feedback sheet has no trading bot tick box: the practice account already exists, so the box
 * asked for interest in nothing (Lyra-comms, 17 Dec). Feedback sends only what the reader wrote.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FeedbackWidget } from '@/components/FeedbackWidget';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('feedback sheet', () => {
  it('has no trading bot box and sends only the words written', async () => {
    const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) => ({ ok: true, json: async () => ({ ok: true, filed: true }) }));
    vi.stubGlobal('fetch', fetchSpy);
    render(<FeedbackWidget open onClose={() => {}} />);
    expect(screen.queryByText(/trading bot/i)).toBeNull();
    expect(document.querySelector('input[type="checkbox"]')).toBeNull();
    fireEvent.change(document.querySelector('textarea') as HTMLTextAreaElement, { target: { value: 'a bug' } });
    fireEvent.click(screen.getByText('Send feedback', { selector: 'button' }));
    const posts = () => fetchSpy.mock.calls.filter(([, init]) => init?.method === 'POST');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(JSON.parse(String(posts()[0][1]?.body)).message).toBe('a bug');
  });
});
