/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SubscribeForm } from '@/components/subscribe/SubscribeForm';
import { BRIEFING_NOT_YET, BRIEFING_WHEN, briefingIsOn, subscriberBriefingIsOn } from '@/lib/briefing-schedule';
import { confirmSubscriptionEmail } from '@/lib/email/subscribe-templates';

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const email = () => confirmSubscriptionEmail({ confirmUrl: 'https://lyra.example/c', summary: 'everything' });

describe('what is promised about the free evening briefing', () => {
  it('promises no time while it is off, which is the default', () => {
    vi.stubEnv('FREE_BRIEFING_ENABLED', '');
    expect(briefingIsOn()).toBe(false);
    for (const text of [email().text, email().html]) {
      expect(text).toContain(BRIEFING_NOT_YET);
      expect(text).not.toMatch(/8pm|next weekday/);
    }
    render(<SubscribeForm telegram email />);
    expect(screen.getByText(new RegExp('not being sent yet'))).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/8pm/);
  });

  it('promises no subscriber a time while the briefing is only published in the app', () => {
    vi.stubEnv('FREE_BRIEFING_ENABLED', '1');
    vi.stubEnv('SUBSCRIBER_BRIEFING_ENABLED', '');
    expect(briefingIsOn()).toBe(true);
    expect(subscriberBriefingIsOn()).toBe(false);
    expect(email().text).toContain(BRIEFING_NOT_YET);
    expect(email().text).not.toMatch(/8pm|next weekday/);
  });

  it('names the send time once subscribers are being sent it', () => {
    vi.stubEnv('FREE_BRIEFING_ENABLED', '1');
    vi.stubEnv('SUBSCRIBER_BRIEFING_ENABLED', '1');
    expect(email().text).toContain(BRIEFING_WHEN);
    expect(email().html).toContain(BRIEFING_WHEN);
    render(<SubscribeForm telegram email live />);
    expect(document.body.textContent).toContain(BRIEFING_WHEN);
    expect(document.body.textContent).not.toContain('not being sent yet');
  });
});

it('uses the existing email confirmation with all topics for launch signup', async () => {
  const fetchStub = vi.fn(async (..._args: [string, RequestInit]) => Response.json({ ok: true, channel: 'email' }));
  vi.stubGlobal('fetch', fetchStub);
  render(<SubscribeForm telegram email />);
  fireEvent.click(screen.getByRole('button', { name: 'Tell me when it starts' }));
  expect(screen.queryByRole('group', { name: 'Topics' })).toBeNull();
  fireEvent.change(screen.getByRole('textbox', { name: 'Email address' }), { target: { value: 'reader@example.test' } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm by email' }));
  await waitFor(() => expect(fetchStub).toHaveBeenCalledTimes(1));
  expect(JSON.parse(String(fetchStub.mock.calls[0]?.[1].body))).toMatchObject({
    channel: 'email', email: 'reader@example.test', topics: [], holdings: [],
  });
});
