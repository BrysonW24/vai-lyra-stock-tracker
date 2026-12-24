// @vitest-environment jsdom
/** The header search box is one target: a press anywhere on it lands in the field, and the matches stay up. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TickerQuickSearch } from '@/components/TickerQuickSearch';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function typing(text: string): HTMLInputElement {
  render(
    <>
      <TickerQuickSearch />
      <button type="button">elsewhere</button>
    </>,
  );
  const field = screen.getByLabelText<HTMLInputElement>('Search a ticker');
  act(() => field.focus());
  fireEvent.change(field, { target: { value: text } });
  return field;
}

const later = () => act(() => void vi.advanceTimersByTime(400));

describe('the header search box', () => {
  it('passes a press on its magnifier to the field', () => {
    render(<TickerQuickSearch />);
    const field = screen.getByLabelText<HTMLInputElement>('Search a ticker');
    const pressed = vi.fn();
    field.addEventListener('click', pressed);

    const magnifier = field.parentElement!.querySelector('svg')!;
    fireEvent.click(magnifier);

    expect(field.labels?.[0]).toBe(field.parentElement);
    expect(pressed).toHaveBeenCalledTimes(1);
  });

  it('keeps the matches up when the field loses focus and gets it straight back', () => {
    const field = typing('palo');
    expect(screen.getByText('PANW')).toBeTruthy();

    act(() => field.blur());
    act(() => field.focus());
    later();

    expect(screen.getByText('PANW')).toBeTruthy();
  });

  it('still closes the matches when focus goes somewhere else', () => {
    const field = typing('palo');
    expect(screen.getByText('PANW')).toBeTruthy();

    act(() => screen.getByRole('button', { name: 'elsewhere' }).focus());
    later();

    expect(document.activeElement).not.toBe(field);
    expect(screen.queryByText('PANW')).toBeNull();
  });
});
