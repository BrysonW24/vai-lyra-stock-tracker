// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import { CalculatorsView } from '../CalculatorsView';

/**
 * Every calculator once showed the answer for the PREVIOUS input, and nothing until a slider moved.
 * These pin the answer on screen to the inputs on screen.
 */

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

const answer = (label: string) => screen.getByText(label, { selector: 'p' }).nextElementSibling?.textContent;
const open = (tab: string) => fireEvent.click(screen.getByRole('button', { name: tab }));

describe('CalculatorsView', () => {
  it('shows the position size for the risk on screen: 2% of $50,000 is 200 shares and $1,000', () => {
    render(<CalculatorsView />);
    open('Position Size');
    expect(answer('Shares')).toBe('100.0000');

    const risk = screen.getByText(/Risk % per Trade/).nextElementSibling as HTMLInputElement;
    fireEvent.change(risk, { target: { value: '2' } });

    expect(answer('Shares')).toBe('200.0000');
    expect(answer('Risk $ per Trade')).toContain('1,000');
  });

  it('shows an answer on every tab before anything is touched', () => {
    render(<CalculatorsView />);
    expect(screen.getByText('Final Balance')).toBeTruthy();
    for (const [tab, result] of [
      ['Dividends', 'Year 1 Income'],
      ['Position Size', 'Shares'],
      ['CAGR / Rule 72', 'Doubling Time'],
      ['Dollar-Cost Avg', 'Total Units'],
      ['Profit Target', 'Target Price'],
    ]) {
      open(tab);
      expect(screen.getByText(result, { selector: 'p' })).toBeTruthy();
    }
  });

  it('shows no position size while a price box is empty', () => {
    render(<CalculatorsView />);
    open('Position Size');
    const entry = screen.getByText(/Entry Price/).nextElementSibling as HTMLInputElement;
    fireEvent.change(entry, { target: { value: '' } });
    expect(screen.queryByText('Position Details')).toBeNull();
  });
});
