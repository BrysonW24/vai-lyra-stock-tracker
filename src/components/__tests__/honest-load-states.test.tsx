// @vitest-environment jsdom
/** A refused or unfiled answer is said to be one, not read as a good one. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FeedbackWidget } from '@/components/FeedbackWidget';
import { TrackRecordView } from '@/components/track-record/TrackRecordView';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('track record', () => {
  it('says it could not load when the answer is a 429 with no groups', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 429, json: async () => ({ ok: false, error: 'Rate limit exceeded.' }) })));
    render(<TrackRecordView />);
    expect(await screen.findByText(/Could not load the track record/)).toBeTruthy();
  });
});

describe('feedback', () => {
  const send = async (reply: object) => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => reply })));
    render(<FeedbackWidget open onClose={() => {}} />);
    fireEvent.change(document.querySelector('textarea') as HTMLTextAreaElement, { target: { value: 'a bug' } });
    fireEvent.click(screen.getByText('Send feedback', { selector: 'button' }));
  };

  it('says it was not filed when the server did not put it on the board', async () => {
    await send({ ok: true, filed: false });
    expect(await screen.findByText(/not filed on our board/)).toBeTruthy();
    expect(screen.queryByText(/Thanks - we got it/)).toBeNull();
  });

  it('still thanks the reader when it was filed', async () => {
    await send({ ok: true, filed: true });
    await waitFor(() => expect(screen.getByText(/Thanks - we got it/)).toBeTruthy());
  });
});
