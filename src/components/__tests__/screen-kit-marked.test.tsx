// @vitest-environment jsdom
/** MarkedChart: a made-up shape with its parts named on it. The words are silent, and `label` says the same. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MarkedChart } from '@/components/ScreenKitMarked';

afterEach(cleanup);

const base = { top: 100, bottom: 0, days: ['Jan', 'Mar'], label: 'Example: a made-up price' };
const word = (says: string) => screen.getByText(says);

describe('MarkedChart', () => {
  it('draws nothing under two points', () => {
    const { container } = render(<MarkedChart {...base} lines={[{ look: 'own', points: [50] }]} labels={[{ says: 'Example', look: 'plain', at: 0, value: 50 }]} />);
    expect(container.innerHTML).toBe('');
  });

  it('puts plain words over their point, or under it when asked', () => {
    render(<MarkedChart {...base} lines={[{ look: 'own', points: [50, 60, 70] }]} labels={[{ says: 'Over', look: 'plain', at: 1, value: 60 }, { says: 'Under', look: 'plain', side: 'under', at: 1, value: 60 }]} />);
    // Both stand at the point's own height. Only the room above or below it differs.
    expect([word('Over').style.top, word('Under').style.top]).toEqual(['40%', '40%']);
    expect(word('Over').className).toContain('-mt-[22px]');
    expect(word('Under').className).toContain(' mt-[8px]');
    expect(word('Under').className).not.toContain('-mt-');
  });

  it('leans words in from either edge', () => {
    render(<MarkedChart {...base} lines={[{ look: 'own', points: [50, 60, 70] }]} labels={[{ says: 'First', look: 'plain', at: 0, value: 50 }, { says: 'Last', look: 'plain', at: 2, value: 70 }]} />);
    expect(parseFloat(word('First').style.left)).toBe(0);
    expect(parseFloat(word('Last').style.right)).toBe(0);
  });

  it('is one picture by its label, with its words silent', () => {
    render(<MarkedChart {...base} lines={[{ look: 'own', points: [50, 60] }]} labels={[{ says: 'Example', look: 'tip', side: 'over', at: 1, value: 60 }]} />);
    expect(screen.getByRole('img', { name: 'Example: a made-up price' })).toBeTruthy();
    expect(word('Example').getAttribute('aria-hidden')).toBe('true');
  });
});
