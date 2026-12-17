// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Toggle } from '@/components/Toggle';

describe('shared switch on a dark card', () => {
  it('changes the setting through its labelled switch', () => {
    const onChange = vi.fn();
    render(<Toggle checked={false} onChange={onChange} label="Daily digest" />);
    const switchButton = screen.getByRole('switch', { name: 'Daily digest' });
    expect(switchButton.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(switchButton);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
