// @vitest-environment jsdom
/** "Your money" as onboarding-money.html draws it: two screens, the boxes, the button and the outcomes. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <a href={href} className={className}>{children}</a>,
}));

import { CapitalContextForm } from '@/components/onboarding/CapitalContextForm';
import type { CapitalContext } from '@/lib/onboarding';

afterEach(cleanup);

function Money({ start = {}, deviceOnly = true }: { start?: CapitalContext; deviceOnly?: boolean }) {
  const [capital, setCapital] = useState<CapitalContext>(start);
  return <CapitalContextForm capital={capital} onChange={setCapital} onNext={() => {}} onClose={() => {}} deviceOnly={deviceOnly} />;
}

// The kit keeps the last two words of a line together with a no-break space.
const plain = (text: string | null | undefined) => text?.replace(/\u00a0/g, ' ') ?? null;
const source = () => plain(document.querySelector('a[href="/account/how-it-works"]')?.parentElement?.textContent);
const box = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;

describe('1 of 2: How much to invest?', () => {
  it('says it is optional, one sentence to a line, and where it is saved', () => {
    render(<Money />);
    expect(screen.getByRole('heading', { level: 1, name: 'How much to invest?' })).toBeTruthy();
    const sub = document.querySelector('h1 ~ div p');
    expect([...sub!.querySelectorAll('span.block')].map((line) => plain(line.textContent))).toEqual(['Optional.', 'Used for what-if sums only.']);
    expect(source()).toBe('Lyra never moves money · Saved on this device · How it works');
    cleanup();
    render(<Money deviceOnly={false} />);
    expect(source()).toBe('Lyra never moves money · Saved to your account · How it works');
  });

  it('draws an empty box with its example only, and a figure with its currency sign once left', () => {
    render(<Money />);
    expect(document.body.textContent).not.toContain('AUD $');
    expect(box('Added each month').placeholder).toBe('e.g. 500');
    const cash = box('Cash available');
    fireEvent.focus(cash);
    fireEvent.change(cash, { target: { value: '5000' } });
    expect(cash.value).toBe('5000');
    fireEvent.blur(cash);
    expect(cash.value).toBe('A$5,000');
    // Back in the box, the figure is as typed, so nothing changes under the reader's hands.
    fireEvent.focus(cash);
    expect(cash.value).toBe('5000');
  });

  it('follows the account currency', () => {
    render(<Money start={{ baseCurrency: 'USD', monthlyContribution: 500 }} />);
    expect(box('Added each month').value).toBe('US$500');
  });

  it('changes the sign, never the amount, when another currency is chosen', () => {
    render(<Money start={{ baseCurrency: 'AUD', cashAvailable: 80_000, monthlyContribution: 500 }} />);
    expect(box('Added each month').value).toBe('A$500');
    fireEvent.click(screen.getByRole('button', { name: 'USD' }));
    expect(box('Added each month').value).toBe('US$500');
    fireEvent.click(screen.getByRole('button', { name: 'AUD' }));
    expect(box('Added each month').value).toBe('A$500');
  });

  it('turns Continue quiet while a box is wrong', () => {
    render(<Money />);
    const continueButton = screen.getByRole('button', { name: 'Continue' });
    expect(continueButton.className).toContain('lyra-brand-gradient');
    const cash = box('Cash available');
    fireEvent.focus(cash);
    fireEvent.change(cash, { target: { value: '5,000 dollars' } });
    expect(screen.getByRole('alert').textContent).toBe('Numbers only.');
    expect(cash.className).toContain('border-[1.5px] border-negative');
    expect(continueButton.className).not.toContain('lyra-brand-gradient');
    expect((continueButton as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('2 of 2: The most in one holding?', () => {
  it('asks it in the render\'s words, which are true: Lyra flags a holding past this share', () => {
    render(<Money />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('heading', { level: 1, name: 'The most in one holding?' })).toBeTruthy();
    expect(screen.getByText('Lyra flags a holding that grows past this.')).toBeTruthy();
    // The source line sits on screen 1 only, as the render draws it.
    expect(source()).toBeNull();
    expect(screen.getAllByRole('button', { pressed: false }).map((chip) => chip.textContent).filter((t) => /%$/.test(t ?? ''))).toEqual(['5%', '10%', '15%', '20%']);
  });

  it('keeps the six outcomes, with the render\'s icons, and the simulations switch', () => {
    render(<Money />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const rows = screen.getAllByRole('radio').map((radio) => radio.closest('label')!);
    expect(rows.map((row) => row.textContent)).toEqual([
      'Portfolio growth', 'Income from trading', 'Dividend income', 'Keeping what I have', 'Learning and discipline', 'High-growth tech exposure',
    ]);
    expect(rows.map((row) => [...row.querySelector('svg')!.classList].find((name) => name.startsWith('lucide-')))).toEqual([
      'lucide-trending-up', 'lucide-coins', 'lucide-piggy-bank', 'lucide-shield', 'lucide-graduation-cap', 'lucide-cpu',
    ]);
    expect(screen.getByRole('switch', { name: 'Enable portfolio simulations' })).toBeTruthy();
  });
});
