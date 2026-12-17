/**
 * The events, IPO and news syncs need a data key the app cannot see. A screen must say what has synced, never that a job will fill it.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NothingSyncedYet } from '@/components/DataUnavailable';
import { IntelligenceFeed } from '@/components/intelligence/IntelligenceFeed';

describe('screens fed by a sync that may be off', () => {
  it('say nothing has synced without promising that it will', () => {
    const text = renderToStaticMarkup(createElement(NothingSyncedYet, { what: 'IPO listings' }));
    expect(text).toContain('No IPO listings yet');
    expect(text).not.toMatch(/nightly|fills in|will/i);
  });

  it('name no nightly job on live news with no hype scores', () => {
    const text = renderToStaticMarkup(createElement(IntelligenceFeed, { feed: [], hypeMap: {}, source: 'live' }));
    expect(text).toContain('Story counts have not been computed yet');
    expect(text).not.toMatch(/nightly/i);
  });
});
