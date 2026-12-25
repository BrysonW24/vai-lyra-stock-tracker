// @vitest-environment jsdom
/** One RSI reading on its line: where the dot sits, what a screen reader hears, and nothing for a reading that is not a number. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { RsiReading } from '@/components/education/RsiReading';

afterEach(cleanup);

const dot = () => document.querySelector<HTMLElement>('[data-reading]')!.style.left;

describe('RsiReading', () => {
  it('puts the dot at the reading and marks 30 and 70', () => {
    render(<RsiReading reading={38} name="RSI of LOW" />);
    expect(dot()).toBe('38%');
    expect([...document.querySelectorAll<HTMLElement>('[data-level]')].map((level) => level.style.left)).toEqual(['30%', '70%']);
    expect(screen.getByText('Oversold 30')).toBeTruthy();
    expect(screen.getByText('Overbought 70')).toBeTruthy();
  });

  it('says which side of the levels the reading is on', () => {
    const heard = (reading: number) => {
      const { unmount } = render(<RsiReading reading={reading} name="RSI of LOW" />);
      const words = screen.getByRole('img').getAttribute('aria-label')!;
      unmount();
      return words;
    };
    expect(heard(24)).toContain('24 on a line from 0 to 100, at or below 30, oversold');
    expect(heard(30)).toContain('at or below 30, oversold');
    expect(heard(55)).toContain('between the two levels');
    expect(heard(70)).toContain('at or above 70, overbought');
  });

  it('keeps a reading past either end on the line', () => {
    const { unmount } = render(<RsiReading reading={140} name="RSI of LOW" />);
    expect(dot()).toBe('100%');
    unmount();
    render(<RsiReading reading={-3} name="RSI of LOW" />);
    expect(dot()).toBe('0%');
  });

  it('draws nothing for a reading that is not a number', () => {
    const { container } = render(<RsiReading reading={Number.NaN} name="RSI of LOW" />);
    expect(container.innerHTML).toBe('');
  });
});
