// @vitest-environment jsdom
/** Row 546: words a phone reader needs are visible, and nothing is cut to "S..". */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ListRow } from '@/components/phone/ListRow';
import { FindingCard } from '@/components/findings/FindingCard';
import type { Finding } from '@/lib/findings/types';

afterEach(cleanup);

describe('row 546', () => {
  it('a row figure can carry a visible word, not only a screen-reader one', () => {
    const { container } = render(
      <ul>
        <ListRow title="NVDA" figures={[{ figure: { kind: 'percent', value: -4 }, missing: 'No price today', label: 'Today', showLabel: true }]} />
      </ul>,
    );
    const word = screen.getByText('Today');
    expect(word.className).not.toContain('sr-only');
    expect(container.textContent).toContain('Today');
  });

  it('without showLabel the word stays for screen readers only', () => {
    render(
      <ul>
        <ListRow title="NVDA" figures={[{ figure: { kind: 'percent', value: -4 }, missing: 'x', label: 'Today' }]} />
      </ul>,
    );
    expect(screen.getByText(/Today/).className).toContain('sr-only');
  });

  it('a finding title and summary wrap in full, never truncate or clamp', () => {
    const long = 'A very long finding title that used to be cut off at the end of the card on a phone screen';
    const finding = { id: 'f1', symbol: 'ABC', state: 'new', title: long, summary: long + ' and its summary', scores: { total: 0 } } as unknown as Finding;
    const { container } = render(<FindingCard finding={finding} onOpen={() => undefined} />);
    expect(container.textContent).toContain(long);
    expect(container.querySelector('.truncate')).toBeNull();
    expect(container.querySelector('.line-clamp-2')).toBeNull();
  });
});
