// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LiveWire } from '@/components/LiveWire';

afterEach(cleanup);

describe('the empty wire', () => {
  it('in Solo has no sample badge and promises no rows', () => {
    const { container } = render(<LiveWire items={[]} solo />);
    expect(screen.getByText(/Solo keeps no history of signal changes/)).toBeTruthy();
    expect(screen.queryByText('Sample')).toBeNull();
    expect(container.textContent).not.toMatch(/\byet\b|rows appear|newest first/);
  });

  it('keeps its wording with an account', () => {
    render(<LiveWire items={[]} />);
    expect(screen.getByText(/rows appear as the engine records signal changes/)).toBeTruthy();
    expect(screen.getByText('Sample')).toBeTruthy();
  });
});
