// @vitest-environment jsdom
/** Audit V4-094 (row 446): amounts are capped, show the account currency, and say "Numbers only" instead of silently dropping letters. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CapitalContextForm, MAX_MONEY, parseMoney } from '@/components/onboarding/CapitalContextForm';
import { ONBOARDING_STEPS } from '@/lib/onboarding';

afterEach(cleanup);

describe('parseMoney', () => {
  it('keeps digits, caps long input at a trillion and never goes to exponent form', () => {
    expect(parseMoney('50,000')).toBe(50000);
    expect(parseMoney('')).toBeUndefined();
    expect(parseMoney('99999999999999999999999')).toBe(MAX_MONEY);
    expect(String(parseMoney('99999999999999999999999'))).not.toMatch(/e/);
  });
});

describe('money fields', () => {
  it('show the account currency code beside each box and say Numbers only for a letter', () => {
    const onChange = vi.fn();
    const { container } = render(<CapitalContextForm capital={{ baseCurrency: 'GBP' } as never} onChange={onChange} onNext={() => {}} />);
    expect(container.textContent).toContain('GBP');
    const box = container.querySelector('input[inputmode="numeric"]') as HTMLInputElement;
    fireEvent.change(box, { target: { value: '12ab' } });
    expect(screen.getByRole('alert').textContent).toBe('Numbers only.');
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ cashAvailable: 12 }));
  });

  it('is named Your money (optional)', () => {
    expect(ONBOARDING_STEPS.find((s) => s.name === 'Capital Context')?.title).toBe('Your money (optional).');
  });
});
