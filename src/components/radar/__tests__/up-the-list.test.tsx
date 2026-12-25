// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { UpTheListBody, UpTheListRow } from '@/components/radar/UpTheList';
import { EXAMPLE_CLOSES } from '@/components/radar/up-the-list-example';
import { upTheList } from '@/lib/market/up-the-list';

afterEach(cleanup);
const open = (symbol: string) => [...document.querySelectorAll(`[data-dot-of="${symbol}"]`)].map((dot) => dot.hasAttribute('data-open'));

describe('Up the list', () => {
  it('answers first, ends each line in its score and dates the closes', () => {
    render(<UpTheListBody list={upTheList(EXAMPLE_CLOSES)} />);
    expect(screen.getByText('NVDA climbed from third to first.')).toBeTruthy();
    expect(screen.getByText('NVDA 88')).toBeTruthy();
    expect(screen.queryByText(/^ORCL/)).toBeNull();
    expect(screen.getByText('ADBE: new on Mon')).toBeTruthy();
    expect(screen.getByText(/Scores: Lyra's Radar, five closes, Thu 17 to Wed 23 Dec/)).toBeTruthy();
    expect(screen.queryByText(/Sample figures/)).toBeNull();
  });

  it('opens the dot where a name joined or left, and no other', () => {
    render(<UpTheListBody list={upTheList(EXAMPLE_CLOSES)} />);
    expect(open('ADBE')).toEqual([true, false, false]);
    expect(open('ORCL')).toEqual([false, true]);
    expect(open('NVDA')).toEqual([false, false, false, false, false]);
  });

  it('says it is not drawn when the closes could not be read', async () => {
    await act(async () => void render(<UpTheListRow list={Promise.resolve(null)} />));
    expect(screen.getByText('Not drawn')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });
});
