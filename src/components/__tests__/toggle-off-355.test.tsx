// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Toggle } from '@/components/Toggle';

function luminance(hex: string): number {
  const channels = hex.match(/[0-9a-f]{2}/gi)!.map((channel) => {
    const value = parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

describe('shared switch on a dark card', () => {
  it('keeps the off track distinguishable from the dark panel', () => {
    const tokens = readFileSync('src/styles/lyra-tokens.css', 'utf8');
    const dark = tokens.slice(0, tokens.indexOf(":root[data-theme='light']"));
    const color = (name: string) => dark.match(new RegExp(`--lyra-${name}: #([0-9a-f]{6})`, 'i'))![1];
    const track = luminance(color('switch-off'));
    const panel = luminance(color('panel'));
    expect((track + 0.05) / (panel + 0.05)).toBeGreaterThanOrEqual(3);
  });

  it('changes the setting through its labelled 44px hit area', () => {
    const onChange = vi.fn();
    render(<Toggle checked={false} onChange={onChange} label="Daily digest" />);
    const switchButton = screen.getByRole('switch', { name: 'Daily digest' });
    expect(switchButton.getAttribute('aria-checked')).toBe('false');
    expect(switchButton.className).toContain('bg-[var(--lyra-switch-off)]');
    expect(switchButton.className).toContain('after:-inset-y-[8px]');
    fireEvent.click(switchButton);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
