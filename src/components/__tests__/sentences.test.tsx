// @vitest-environment jsdom
/** One sentence to a line, whatever shape the words arrive in. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Sentences, SentencesText } from '@/components/Sentences';
import { splitSentences } from '@/lib/sentences';
import { joins } from '../../../scripts/check-sentence-lines.mjs';

afterEach(cleanup);

const lines = (container: HTMLElement) => [...container.querySelectorAll('span.block')].map((line) => line.textContent?.replace(/\s/g, ' '));

describe('Sentences', () => {
  it('puts each part on its own line, headline bold, facts small and muted', () => {
    const { container } = render(<Sentences headline="Scan failed." lines={['Your list is safe.']} facts={['13 Dec, 9:00pm']} />);
    expect(lines(container)).toEqual(['Scan failed.', 'Your list is safe.', '13 Dec, 9:00pm']);
    expect(container.querySelector('span.block')?.className).toContain('font-semibold');
    expect(container.textContent?.replace(/\s/g, ' ')).toBe('Scan failed. Your list is safe. 13 Dec, 9:00pm');
  });

  it('splits two sentences handed over as one part', () => {
    const { container } = render(<Sentences headline="Saved here. Nothing is sent." />);
    expect(lines(container)).toEqual(['Saved here.', 'Nothing is sent.']);
  });

  it('splits a string that arrives whole, keeping names, prices and short forms together', () => {
    const { container } = render(<SentencesText text="Vivacity.ai costs $5.50, e.g. Nvidia alerts. Cancel any time." />);
    expect(lines(container)).toEqual(['Vivacity.ai costs $5.50, e.g. Nvidia alerts.', 'Cancel any time.']);
  });

  it('leaves the words as plain text and asks the browser to keep the last line from being one word', () => {
    const { container } = render(<Sentences headline="This is not an empty book." />);
    const line = container.querySelector('span.block');
    expect(line?.textContent).toBe('This is not an empty book.');
    expect(line?.childElementCount).toBe(0);
    expect(line?.classList.contains('text-pretty')).toBe(true);
  });

  it('breaks where the source scan counts a join', () => {
    for (const text of ['One here. Two here? "Three" here! And four.', 'Large names, e.g. Nvidia. Done.', 'Vivacity.ai and $5.50 only']) {
      expect(splitSentences(text).length - 1).toBe(joins(text));
    }
  });
});
