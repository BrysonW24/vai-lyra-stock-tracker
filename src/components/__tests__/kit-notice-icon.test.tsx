// @vitest-environment jsdom
/**
 * The kit notice with a small icon, as explore-themes.html and explore-findings.html draw it: an amber
 * card, a 20px icon at the start, the first line bold and the rest below.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { Clock } from 'lucide-react';
import { afterEach, describe, expect, it } from 'vitest';
import { Notice } from '@/components/ScreenKit';

afterEach(cleanup);

describe('Notice with an icon', () => {
  it('draws the icon before the words and keeps the first line bold', () => {
    render(<Notice kind="caution" icon={Clock} headline="Written research to June 2026" lines={['Not a live feed. Theme scores are research scores.']} />);
    const notice = screen.getByRole('status');
    const svg = notice.querySelector('svg');
    expect(svg).toBeTruthy();
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(notice.firstElementChild?.tagName.toLowerCase()).toBe('svg');
    expect(notice.className).toContain('bg-accent-tint');
    expect(screen.getByText('Written research to June 2026').className).toContain('font-semibold');
    // Sentences keeps the last words of a line together with no-break spaces.
    const words = notice.textContent?.replace(/\u00a0/g, ' ');
    expect(words).toContain('Not a live feed.');
    expect(words).toContain('Theme scores are research scores.');
  });

  it('draws no icon when none is given', () => {
    render(<Notice headline="Example findings" />);
    expect(screen.getByRole('status').querySelector('svg')).toBeNull();
  });
});
