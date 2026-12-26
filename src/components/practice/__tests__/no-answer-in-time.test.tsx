// @vitest-environment jsdom
/** A request that never answers is given up on, and each screen then says only what it knows. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));

import { GoalTargetEditor } from '@/components/GoalTargetEditor';
import { HomeRoad } from '@/components/goal/HomeRoad';
import { TryWithPretendMoney } from '@/components/practice/TryWithPretendMoney';
import { useDidItPay } from '@/components/track-record/DidItPay';

/** Every limit asked for, and a way to let the time run out. */
let limits: Array<{ ms: number; end: () => void }>;
const runOut = () => act(async () => limits.forEach(({ end }) => end()));
const never = (_address: string, init?: RequestInit) => new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('too slow'))));

beforeEach(() => {
  limits = [];
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const control = new AbortController();
    limits.push({ ms, end: () => control.abort() });
    return control.signal;
  });
  vi.stubGlobal('fetch', vi.fn(never));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('the pretend trade sheet stops reading and can be tried again, and never gives up before the server does', async () => {
  render(<TryWithPretendMoney symbol="NWR" cameFrom="stock_page" />);
  fireEvent.click(screen.getByRole('button', { name: 'Try it with pretend money' }));
  await vi.waitFor(() => expect(limits).toHaveLength(1));
  // route.test.ts holds the server to 30 seconds.
  expect(limits[0]!.ms).toBeGreaterThan(30_000);
  await runOut();
  expect(await screen.findByText('Lyra could not read a price just now, so try again.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
});

it("Home's road says it did not load", async () => {
  render(<HomeRoad amountNow={1} currency="AUD" />);
  await runOut();
  expect(await screen.findByText('The road did not load.')).toBeTruthy();
});

it('the goal editor does not claim that nothing was saved', async () => {
  render(<GoalTargetEditor currentTarget={5000} />);
  fireEvent.click(screen.getByRole('button', { name: 'Edit target' }));
  fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
  await runOut();
  expect(await screen.findByText("No answer came back, so Lyra can't tell whether that saved.")).toBeTruthy();
});

it("a trade's page ends as a failed read", async () => {
  const Trade = () => <p>{useDidItPay('trade-1').read.state}</p>;
  render(<Trade />);
  expect(screen.getByText('loading')).toBeTruthy();
  await runOut();
  expect(await screen.findByText('failed')).toBeTruthy();
});
