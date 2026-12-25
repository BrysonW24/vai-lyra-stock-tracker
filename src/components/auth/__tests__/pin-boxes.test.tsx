// @vitest-environment jsdom
/** auth-forgot-pin-b-v3.html, frame 4: six boxes drawn over one real field. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { PinBoxes } from '@/components/auth/PinBoxes';

afterEach(cleanup);

function Held({ show = false, error }: { show?: boolean; error?: string }) {
  const [value, setValue] = useState('');
  return <PinBoxes label="New PIN" name="pin" value={value} onChange={setValue} show={show} hint="6 digits, numbers only" error={error} />;
}
const field = () => screen.getByLabelText('New PIN') as HTMLInputElement;
const arrive = (value: string) => fireEvent.change(field(), { target: { value } });
const drawn = () => [...document.querySelectorAll('[data-pin-box]')].map((box) => box.textContent);

describe('the six PIN boxes', () => {
  it('is one named field, with the six boxes hidden from a screen reader', () => {
    render(<Held />);
    expect(document.querySelectorAll('input')).toHaveLength(1);
    expect(field().name).toBe('pin');
    expect(document.querySelectorAll('[data-pin-box]')).toHaveLength(6);
    const boxes = document.querySelector('[data-pin-boxes]')!;
    expect(boxes.getAttribute('aria-hidden')).toBe('true');
    // The boxes come after the field, so they are drawn over it.
    expect(field().compareDocumentPosition(boxes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(field().getAttribute('aria-describedby')).toBe(screen.getByText('6 digits, numbers only').id);
  });

  it('is a field a keyboard and a password manager can fill: numbers, a new password, no cut on what arrives', () => {
    render(<Held />);
    expect(field().inputMode).toBe('numeric');
    expect(field().autocomplete).toBe('new-password');
    expect(field().hasAttribute('maxlength')).toBe(false);
    expect(field().type).toBe('password');
  });

  it('fills the boxes from the left as digits are typed, as dots', () => {
    render(<Held />);
    arrive('2');
    arrive('24');
    expect(drawn()).toEqual(['\u2022', '\u2022', '', '', '', '']);
  });

  it('takes a paste or a filled value arriving all at once', () => {
    render(<Held />);
    arrive('246810');
    expect(field().value).toBe('246810');
    expect(drawn()).toEqual(Array(6).fill('\u2022'));
  });

  it('keeps only digits, and only six, from whatever arrives', () => {
    render(<Held />);
    arrive(' 24-68 10 99');
    expect(field().value).toBe('246810');
    arrive('246 810');
    expect(field().value).toBe('246810');
    arrive('abc');
    expect(field().value).toBe('');
  });

  it('empties a box when a digit is deleted', () => {
    render(<Held />);
    arrive('2468');
    arrive('246');
    expect(drawn()).toEqual(['\u2022', '\u2022', '\u2022', '', '', '']);
  });

  it('draws the digits when asked to show them', () => {
    render(<Held show />);
    arrive('2468');
    expect(field().type).toBe('text');
    expect(drawn()).toEqual(['2', '4', '6', '8', '', '']);
  });

  it('says a problem in place of the hint, and marks the field', () => {
    render(<Held error="Your PIN is 6 digits, numbers only." />);
    expect(screen.getByRole('alert').textContent).toBe('Your PIN is 6 digits, numbers only.');
    expect(field().getAttribute('aria-invalid')).toBe('true');
    expect(screen.queryByText('6 digits, numbers only')).toBeNull();
  });
});
