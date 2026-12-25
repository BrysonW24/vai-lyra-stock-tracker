// @vitest-environment jsdom
/**
 * On a slow phone the page can be typed in before the app has started. A box the server sends already open has to keep
 * what was typed: Home's goal lost it, and Save then asked for an amount (Lyra-ci/cd's loop, 25 Dec 2026).
 */
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeGoalProgress } from '@/lib/goal';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/', useSearchParams: () => new URLSearchParams(),
}));

import OnboardingPage from '@/app/onboarding/page';
import { TextArea, TextField } from '@/components/ScreenKitForms';
import { SimpleGoal } from '@/components/simple/SimpleGoal';
import { TradeLogView } from '@/components/trades/TradeLogView';

let root: Root | undefined;
let host: HTMLElement;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  host?.remove();
  cleanup();
  vi.unstubAllGlobals();
});

/** The page as the server sends it, `type` done by a reader before the app is there, then the app starting. */
async function typedThenStarted(element: React.ReactElement, type: (page: ReturnType<typeof within>) => void) {
  host = document.body.appendChild(document.createElement('div'));
  host.innerHTML = renderToString(element);
  type(within(host));
  const wrong: unknown[] = [];
  root = await act(async () => hydrateRoot(host, element, { onRecoverableError: (error) => wrong.push(error) }));
  expect(wrong).toEqual([]);
  return within(host);
}

const goalCard = (currentTarget: number | null) => (
  <SimpleGoal
    goal={computeGoalProgress({ equity: 51_610, investedBasis: 40_000, currency: 'USD', cashAvailable: 0, targetAmount: currentTarget })}
    actions={[]} currency="USD" bookValue={48_210} cash={0} currentTarget={currentTarget} canSetTarget editing
  />
);
const amount = (page: ReturnType<typeof within>) => page.getByRole('textbox', { name: 'Your goal amount' }) as HTMLInputElement;

describe("Home's goal, typed in before the app has started", () => {
  it.each([['no goal yet', null], ['a goal already saved', 100_000]])('keeps the amount and saves it, with %s', async (_, saved) => {
    const asked = vi.fn(async (_url: string, _init: RequestInit) => ({ json: async () => ({ ok: true }) }));
    vi.stubGlobal('fetch', asked);
    const page = await typedThenStarted(goalCard(saved), (before) => { amount(before).value = '50000'; });
    expect(amount(page).value).toBe('50000');
    fireEvent.click(page.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(asked).toHaveBeenCalledOnce());
    expect(asked.mock.calls[0]![0]).toBe('/api/account/goal');
    expect(JSON.parse(String(asked.mock.calls[0]![1].body))).toEqual({ targetAmount: 50_000 });
    expect(page.queryByRole('alert')).toBeNull();
  });

  it('nothing typed: the saved goal stays in the box', async () => {
    const page = await typedThenStarted(goalCard(100_000), () => {});
    expect(amount(page).value).toBe('100000');
  });
});

describe("the kit's boxes, typed in before the app has started", () => {
  function Two({ heard, before = '' }: { heard: (value: string) => void; before?: string }) {
    const [line, setLine] = useState('');
    const [words, setWords] = useState(before);
    return <>
      <TextField label="Email" type="email" value={line} onChange={(next) => { heard(next); setLine(next); }} />
      <TextArea label="What should change?" value={words} onChange={(next) => { heard(next); setWords(next); }} />
      <p>{`${line} / ${words}`}</p>
    </>;
  }

  it('one line and several lines are both kept, and the page knows them', async () => {
    const page = await typedThenStarted(<Two heard={() => {}} />, (before) => {
      (before.getByRole('textbox', { name: 'Email' }) as HTMLInputElement).value = 'reader@example.test';
      (before.getByRole('textbox', { name: 'What should change?' }) as HTMLTextAreaElement).value = 'Bigger words';
    });
    expect(page.getByText('reader@example.test / Bigger words')).toBeTruthy();
  });

  it('nothing typed: nothing is reported as typed', async () => {
    const heard = vi.fn();
    await typedThenStarted(<Two heard={heard} before={'One\r\ntwo'} />, () => {});
    expect(heard).not.toHaveBeenCalled();
  });
});

describe('setup and Log a trade', () => {
  // Their boxes are drawn only once the app has started, so there is nothing to type in too early.
  it.each([['setup', <OnboardingPage key="s" />], ['the trade log', <TradeLogView key="t" solo names={{}} />]])('%s sends no box ahead of the app', (_, element) => {
    host = document.createElement('div');
    host.innerHTML = renderToString(element);
    expect(host.querySelectorAll('input, textarea, select')).toHaveLength(0);
  });
});
