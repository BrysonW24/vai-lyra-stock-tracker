// @vitest-environment jsdom
/** The shared failed-read stand-in: the kit's red notice with its words kept, and a full-width Try again. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DataUnavailable } from '@/components/DataUnavailable';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('says the read failed in a red notice, keeps its words, and reloads on Try again', () => {
  const reload = vi.fn();
  vi.stubGlobal('location', { ...window.location, reload });
  render(<DataUnavailable what="the calendar" />);
  const alert = screen.getByRole('alert');
  expect(alert.className).toContain('bg-negative-tint');
  // Sentences joins the last words with a no-break space, so compare with whitespace folded.
  const text = alert.textContent!.replace(/\s+/g, ' ');
  expect(within(alert).getByText('Data unavailable')).toBeTruthy();
  expect(text).toContain('Lyra could not load the calendar just now.');
  expect(text).toContain('Nothing has been lost or changed, and nothing here is a sample.');
  const button = screen.getByRole('button', { name: 'Try again' });
  expect(button.className).toContain('w-full');
  fireEvent.click(button);
  expect(reload).toHaveBeenCalledTimes(1);
});
