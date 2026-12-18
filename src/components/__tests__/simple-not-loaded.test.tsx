// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SimpleNotLoaded } from '@/components/simple/SimpleNotLoaded';
import { HOME_WIDGETS } from '@/lib/command-layout';

afterEach(() => cleanup());

describe('a Home widget switched on while the dashboard could not be read', () => {
  it('says it did not load, under its own name, never a blank', () => {
    render(<SimpleNotLoaded id="holdings" />);
    expect(screen.getByRole('heading', { name: 'Your holdings in depth' })).toBeTruthy();
    expect(screen.getByText('Your holdings in depth did not load.')).toBeTruthy();
    expect(screen.getByText('This is not an empty list.')).toBeTruthy();
  });

  it('has a name for every widget that needs the dashboard', () => {
    for (const id of ['goal-cockpit', 'scores', 'daily-brief', 'next-best', 'prime', 'holdings', 'signals', 'watchlist', 'gov-caps']) {
      expect(HOME_WIDGETS[id]?.label, id).toBeTruthy();
    }
  });
});
