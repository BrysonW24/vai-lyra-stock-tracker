/**
 * The events, IPO and news syncs need a data key the app cannot see, and the fundamentals sync is
 * not built. A screen must say what has synced, never that a job will fill it.
 */
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NothingSyncedYet } from '@/components/DataUnavailable';

describe('screens fed by a sync that may be off', () => {
  it('say nothing has synced without promising that it will', () => {
    const text = renderToStaticMarkup(createElement(NothingSyncedYet, { what: 'IPO listings' }));
    expect(text).toContain('No IPO listings yet');
    expect(text).not.toMatch(/nightly|fills in|will/i);
  });

  it.each(['src/components/fundamentals/FundamentalsView.tsx', 'src/components/intelligence/IntelligenceFeed.tsx'])('names no nightly job in %s', (file) => {
    const shown = readFileSync(file, 'utf8').split('\n').filter((line) => !/^\s*(\{\/\*|\/\/|\*)|say so rather than/.test(line));
    expect(shown.filter((line) => /nightly/i.test(line))).toEqual([]);
  });
});
