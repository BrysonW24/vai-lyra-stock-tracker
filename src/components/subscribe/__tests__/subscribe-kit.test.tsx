// @vitest-environment jsdom
/**
 * /subscribe in the kit (mockups/circle-subscribe.html): the one long form became an opening and three
 * short screens. Layout and words only, so this holds what must not move: the same POST body as the
 * old form for the same answers, every error still shown, the confirm and unsubscribe results, and
 * a second tap on a confirm link (an address already on) still landing on "You are in."
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SubscribeForm } from '@/components/subscribe/SubscribeForm';
import { BRIEFING_WHEN } from '@/lib/briefing-schedule';

type Call = { url: string; init?: RequestInit };
let calls: Call[];
let reply: (call: Call) => Response | Promise<Response>;

beforeEach(() => {
  calls = [];
  reply = () => new Response(JSON.stringify({ ok: true, channel: 'email', status: 'pending' }));
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const call = { url: String(url), init };
    calls.push(call);
    return reply(call);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

/** A notice's words as read: the kit keeps a line's last two words together with a no-break space. */
const words = (el: Element) => (el.textContent ?? '').replace(/\u00a0/g, ' ');
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const posted = () => calls.filter((call) => call.init?.method === 'POST').map((call) => String(call.init?.body));
/** The body the old one-form page sent, built the same way, so key order counts too. */
const oldBody = (channel: string, email: string, topics: string[], holdings: string[]) => JSON.stringify({ channel, email, topics, holdings, source: 'subscribe-page' });

/** Opening -> holdings -> topics -> channel, typing and picking on the way. */
function walk({ holdings = '', topics = [] as string[] } = {}) {
  press('Get the briefing');
  if (holdings) fireEvent.change(screen.getByLabelText('Tickers'), { target: { value: holdings } });
  press(holdings ? 'Continue' : 'Skip');
  for (const topic of topics) press(topic);
  press('Continue');
}

describe('/subscribe sends what the one long form sent', () => {
  it('on Telegram: holdings and topics as before, then the one-tap screen', async () => {
    reply = () => new Response(JSON.stringify({ ok: true, channel: 'telegram', status: 'pending', token: 'tok', telegramUrl: 'https://t.me/lyra_bot?start=tok' }));
    render(<SubscribeForm telegram email live />);
    walk({ holdings: 'nvda, qqq', topics: ['Semiconductors', 'Venture'] });
    press(/Continue to Telegram/);
    await screen.findByText('One tap left.');
    expect(posted()).toEqual([oldBody('telegram', '', ['semiconductors', 'venture'], ['NVDA', 'QQQ'])]);
    expect(screen.getByRole('link', { name: /Open Telegram/ }).getAttribute('href')).toBe('https://t.me/lyra_bot?start=tok');
  });

  it('by email: the trimmed address, then check your email', async () => {
    render(<SubscribeForm telegram email live />);
    walk();
    fireEvent.click(screen.getByRole('radio', { name: 'Email' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Email address' }), { target: { value: '  friend@example.com ' } });
    press(/Send me the briefing/);
    await screen.findByText('Check your email.');
    expect(posted()).toEqual([oldBody('email', 'friend@example.com', [], [])]);
    expect(screen.getByText('We sent a confirmation link to friend@example.com.')).toBeTruthy();
    expect(screen.getByText('Every briefing after that carries an unsubscribe link.')).toBeTruthy();
  });

  it('before the briefing starts: "Tell me when it starts" sends email with no topics or holdings, as before', async () => {
    render(<SubscribeForm telegram email live={false} />);
    expect(screen.getByText(/not being sent yet/)).toBeTruthy();
    press('Tell me when it starts');
    fireEvent.change(screen.getByRole('textbox', { name: 'Email address' }), { target: { value: 'friend@example.com' } });
    press(/Confirm by email/);
    await screen.findByText('Check your email.');
    expect(posted()).toEqual([oldBody('email', 'friend@example.com', [], [])]);
  });

  it('keeps "Just my holdings" on its own, and polls Telegram until the bot is started', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    reply = (call) =>
      call.init?.method === 'POST'
        ? new Response(JSON.stringify({ ok: true, channel: 'telegram', status: 'pending', token: 'tok', telegramUrl: 'https://t.me/lyra_bot?start=tok' }))
        : new Response(JSON.stringify({ ok: true, status: 'active', channel: 'telegram' }));
    render(<SubscribeForm telegram email live />);
    walk({ holdings: 'NVDA', topics: ['Semiconductors', 'Just my holdings'] });
    press(/Continue to Telegram/);
    await screen.findByText('One tap left.');
    expect(posted()).toEqual([oldBody('telegram', '', ['holdings'], ['NVDA'])]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_100);
    });
    await screen.findByText('You are in.');
    expect(calls.some((call) => call.url === '/api/subscribe?token=tok')).toBe(true);
  });
});

describe('/subscribe still shows every error', () => {
  it('what the server said', async () => {
    reply = () => new Response(JSON.stringify({ ok: false, error: 'Enter a valid email address.' }), { status: 400 });
    render(<SubscribeForm telegram={false} email live />);
    walk();
    fireEvent.change(screen.getByRole('textbox', { name: 'Email address' }), { target: { value: 'nope' } });
    fireEvent.submit(screen.getByRole('button', { name: /Send me the briefing/ }).closest('form') as HTMLFormElement);
    expect(words(await screen.findByRole('alert'))).toBe('Enter a valid email address.');
  });

  it('a server answer with no words, and no connection at all', async () => {
    reply = () => new Response(JSON.stringify({ ok: false }), { status: 500 });
    render(<SubscribeForm telegram email={false} live />);
    walk();
    press(/Continue to Telegram/);
    expect(words(await screen.findByRole('alert'))).toBe('Could not subscribe just now - try again shortly.');
    reply = () => Promise.reject(new Error('offline'));
    press(/Continue to Telegram/);
    await waitFor(() => expect(words(screen.getByRole('alert'))).toBe('Could not reach Lyra - check your connection and try again.'));
  });

  it('"Just my holdings" with no holding stops on the topics screen and sends nothing', () => {
    render(<SubscribeForm telegram email live />);
    press('Get the briefing');
    press('Skip');
    press('Just my holdings');
    press('Continue');
    expect(words(screen.getByRole('alert'))).toBe('"Just my holdings" needs at least one holding - add a ticker or pick a topic.');
    expect(screen.getByRole('heading', { name: 'What do you want to hear about?' })).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it('says why on the first screen when neither channel is switched on, and sends nothing', () => {
    render(<SubscribeForm telegram={false} email={false} live />);
    const button = screen.getByRole('button', { name: 'Get the briefing' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('Subscriptions are not switched on in this environment yet.')).toBeTruthy();
    fireEvent.click(button);
    expect(calls).toEqual([]);
  });
});

describe('/subscribe after a link from an email', () => {
  const page = async (params: Record<string, string>) => {
    const mod = (await import('@/app/subscribe/page')) as unknown as { default: (props: object) => ReactNode | Promise<ReactNode> };
    return render(<>{await mod.default({ searchParams: Promise.resolve(params) })}</>);
  };

  it('confirmed, including an address that was already on: you are in, with the unsubscribe promise', async () => {
    await page({ confirmed: '1' });
    expect(words(screen.getByRole('status'))).toContain('You are in.');
    expect(screen.getByText('Every email carries an unsubscribe link.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Subscribe again' })).toBeNull();
    expect(screen.getByRole('link', { name: 'See the app' }).getAttribute('href')).toBe('/welcome');
  });

  it('once subscribers are sent it, names the one send time and no other', async () => {
    vi.stubEnv('FREE_BRIEFING_ENABLED', '1');
    vi.stubEnv('SUBSCRIBER_BRIEFING_ENABLED', '1');
    await page({ confirmed: '1' });
    expect(words(screen.getByRole('status'))).toContain(`The first briefing arrives ${BRIEFING_WHEN}.`);
    cleanup();
    await page({});
    expect(document.body.textContent).toContain(`Sent ${BRIEFING_WHEN}.`);
    expect(document.body.textContent).not.toMatch(/weekday/i);
    vi.unstubAllEnvs();
  });

  it('a confirm link that failed offers to subscribe again', async () => {
    await page({ confirmed: '0' });
    expect(screen.getByText('That link did not work.')).toBeTruthy();
    expect(screen.getByText('It may have expired or been used.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Subscribe again' }).getAttribute('href')).toBe('/subscribe');
  });

  it('unsubscribed, and an unsubscribe link that failed keeps the by-hand way out', async () => {
    await page({ unsubscribed: '1' });
    expect(screen.getByText('Unsubscribed.')).toBeTruthy();
    expect(screen.getByText('Lyra will not email you again.')).toBeTruthy();
    cleanup();
    await page({ unsubscribed: '0' });
    expect(screen.getByText('Reply to any briefing email and we will take you off by hand.')).toBeTruthy();
  });

  it('with no link result, opens on the sign-up', async () => {
    await page({});
    expect(screen.getByRole('heading', { level: 1, name: 'The evening AI briefing' })).toBeTruthy();
    expect(screen.queryByText('You are in.')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Subscribe again' })).toBeNull();
  });
});
