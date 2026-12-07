/**
 * The events, IPO and news syncs need a data key the app cannot see, and the fundamentals sync is
 * not built. A screen must say what has synced, never that a job will fill it.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NothingSyncedYet } from '@/components/DataUnavailable';
import { FundamentalsView } from '@/components/fundamentals/FundamentalsView';
import { IntelligenceFeed } from '@/components/intelligence/IntelligenceFeed';

describe('screens fed by a sync that may be off', () => {
  it('say nothing has synced without promising that it will', () => {
    const text = renderToStaticMarkup(createElement(NothingSyncedYet, { what: 'IPO listings' }));
    expect(text).toContain('No IPO listings yet');
    expect(text).not.toMatch(/nightly|fills in|will/i);
  });

  it('name no nightly job on live fundamentals', () => {
    const text = renderToStaticMarkup(createElement(FundamentalsView, { reports: [], source: 'live' }));
    expect(text).toContain('company financials as last synced.');
    expect(text).not.toMatch(/nightly/i);
  });

  it('name no nightly job on live news with no hype scores', () => {
    const text = renderToStaticMarkup(createElement(IntelligenceFeed, { feed: [], hypeMap: {}, source: 'live' }));
    expect(text).toContain('Hype scores have not been computed yet');
    expect(text).not.toMatch(/nightly/i);
  });
});
