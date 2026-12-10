// @vitest-environment jsdom
/** Row 525: one Source link - name, time read, opens the original in a new tab, 44px, never a dead or unsafe link. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SourceLink, safeSourceUrl } from '@/components/SourceLink';

afterEach(cleanup);

describe('SourceLink', () => {
  it('opens the original in a new tab, safely, with a 44px target and the time read', () => {
    render(<SourceLink name="SEC EDGAR" href="https://www.sec.gov/Archives/edgar/data/1/x.htm" readAt="2026-12-10T02:30:00Z" />);
    const a = screen.getByRole('link', { name: /Source: SEC EDGAR/ });
    expect(a.getAttribute('href')).toBe('https://www.sec.gov/Archives/edgar/data/1/x.htm');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    expect(a.className).toContain('min-h-[44px]');
    expect(a.textContent).toContain('read');
    expect(a.textContent).not.toMatch(/UTC/);
  });

  it('says plainly when no address is stored, and links nothing', () => {
    const { container } = render(<SourceLink name="RBA" href={null} />);
    expect(container.querySelector('a')).toBeNull();
    expect(container.textContent).toContain('no link stored');
  });

  it('never links a javascript: or malformed address', () => {
    expect(safeSourceUrl('javascript:alert(1)')).toBeNull();
    expect(safeSourceUrl('not a url')).toBeNull();
    expect(safeSourceUrl('data:text/html,hi')).toBeNull();
    expect(safeSourceUrl('http://example.com/a')).toBe('http://example.com/a');
    const { container } = render(<SourceLink name="X" href="javascript:alert(1)" />);
    expect(container.querySelector('a')).toBeNull();
  });
});
