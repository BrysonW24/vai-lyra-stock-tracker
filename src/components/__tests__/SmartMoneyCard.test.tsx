// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SmartMoneyCard } from '@/components/SmartMoneyCard';
import { SMART_MONEY } from '@/lib/smart-money';

afterEach(cleanup);

const open = (live: boolean) => {
  render(<SmartMoneyCard items={SMART_MONEY.slice(0, 1)} live={live} />);
  fireEvent.click(screen.getByRole('button', { name: new RegExp(SMART_MONEY[0].ticker) }));
};

describe('the smart money drawer', () => {
  it('does not call a live row a sample', () => {
    open(true);
    expect(screen.getByText('Research only, not financial advice.')).toBeTruthy();
    expect(document.body.textContent).not.toContain('Sample shape');
  });

  it('says a sample row is a sample', () => {
    open(false);
    expect(screen.getByText(/Sample shape\. .* Research only, not financial advice\./)).toBeTruthy();
  });
});
