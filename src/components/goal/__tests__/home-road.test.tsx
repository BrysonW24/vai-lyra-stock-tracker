/** @vitest-environment jsdom */
/** Home's road when it is refused: only the market history's own failure is blamed on the market history. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HomeRoad } from '../HomeRoad';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));
const answers = (status: number) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status })));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Home's road, refused", () => {
  it.each([
    [401, 'You are signed out.', 'Sign in', '/auth/login'],
    [404, 'You have no goal saved now.', 'Set a goal', '/goal/set'],
    [409, 'Your goal has changed.', 'Open your goal', '/goal'],
  ])('%i says "%s" and offers the way on', async (status, line, button, href) => {
    answers(status);
    render(<HomeRoad amountNow={1} currency="AUD" />);
    expect(await screen.findByText(line)).toBeTruthy();
    expect(screen.getByRole('link', { name: button }).getAttribute('href')).toBe(href);
    expect(screen.queryByText(/market history/)).toBeNull();
  });
  it.each([
    [500, 'Your goal did not load.'],
    [502, 'The market history did not load.'],
  ])('%i says "%s" and can be tried again', async (status, line) => {
    answers(status);
    render(<HomeRoad amountNow={1} currency="AUD" />);
    expect(await screen.findByText(line)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
  it('blames nothing it cannot know when no answer came', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))));
    render(<HomeRoad amountNow={1} currency="AUD" />);
    expect(await screen.findByText('The road did not load.')).toBeTruthy();
    expect(screen.queryByText(/market history/)).toBeNull();
  });
});
