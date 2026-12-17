// @vitest-environment jsdom
/**
 * The "Average domain profile" names were cut ("Technical struc...") at every width: they sat in a fixed
 * 96px column with truncate. Each name now has its own line above its bar, so it wraps instead. jsdom
 * has no layout, so this reads the classes that decide it: never truncated, and the kit's 12px size.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { DomainProfileBars } from '../DomainProfileBars';
import { RiskGateSummary } from '../RiskGateSummary';
import type { EWDomain } from '@/lib/emerging-winner/types';
import type { LabResult } from '@/lib/models/lab';

afterEach(cleanup);

const domains: EWDomain[] = [
  { key: 'technical', label: 'Technical structure', score: 80, coverage: 'full', reason: '', subsignals: [] },
  { key: 'government', label: 'Government / policy', score: null, coverage: 'unavailable', reason: '', subsignals: [] },
];

const result = (symbol: string) => ({ symbol, ew: { domains } }) as unknown as LabResult;

describe('Average domain profile names', () => {
  it('shows every name whole, at 12px or more, with its average and coverage', () => {
    render(<DomainProfileBars results={[result('AAA'), result('BBB')]} />);
    for (const name of ['Technical structure', 'Government / policy']) {
      const label = screen.getByText(name);
      expect(Array.from(label.classList)).not.toContain('truncate');
      expect(label.closest('.text-small'), name).not.toBeNull();
      expect(label.className).not.toMatch(/(^|\s)w-\d/); // no fixed-width column
    }
    expect(screen.getByText('80')).toBeTruthy();
    expect(screen.getAllByText('2/2').length).toBe(1);
    expect(screen.getAllByText('0/2').length).toBe(1);
  });

  it('shows every Risk gates name whole, at 12px, with a 12px legend', () => {
    const gated = (symbol: string) =>
      ({
        symbol,
        ew: {
          domains,
          risk: { gates: [{ key: 'manipulation', label: 'Manipulation / promotion', verdict: 'pass', reason: '' }] },
        },
      }) as unknown as LabResult;
    const { container } = render(<RiskGateSummary results={[gated('AAA')]} />);
    for (const label of Array.from(container.querySelectorAll('span.break-words'))) {
      expect(Array.from(label.classList)).not.toContain('truncate');
      expect(Array.from(label.classList)).toContain('text-small');
    }
    expect(container.querySelector('span.break-words')).not.toBeNull();
    expect(screen.getByText('pass').closest('.text-small')).not.toBeNull();
  });
});
