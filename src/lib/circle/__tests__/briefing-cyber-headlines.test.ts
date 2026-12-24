/**
 * Cybersecurity is one of the themes a headline can be about (the founder, 24 Dec 2026). A story on a
 * theme is placed above one that is on none, when both are as new and neither is a deal.
 */
import { describe, expect, it } from 'vitest';
import { articles, hour, type Story } from '../briefing-edition';

const NOW = Date.parse('2026-12-24T09:30:00Z');
/** A made-up story, published two hours before the read. */
const story = (headline: string, slug: string): Story => ({
  headline,
  source: 'Wire',
  url: `https://example.test/${slug}`,
  at: new Date(NOW - 2 * hour).toISOString(),
});
const ranked = (...headlines: Story[]) => articles({ headlines, previous: new Set() }, NOW).map((article) => article.text);

describe('a headline about cybersecurity', () => {
  const plain = story('Northwind Foods opens a second warehouse', 'northwind');

  it.each([
    'Ransomware shuts Kestrel Health clinics for a third day',
    'Regulator fines Brightwater Bank over a data breach',
    'Hackers reach Halden Power control systems',
    'Cybersecurity spending rises again, survey finds',
    'Zero-day flaw found in Orrin Networks routers',
    'Cyber attack hits Halden Ports for a second day',
    'Cyberattack on Kestrel Health traced abroad',
    'Hacking group claims the Brightwater Bank theft',
  ])('is placed above a story on no theme: %s', (headline) => {
    // The plain story is handed in first: only the theme can move the other above it.
    expect(ranked(plain, story(headline, 'cyber'))).toEqual([headline, plain.headline]);
  });

  it('is on the same footing as a chips or robotics story, so the newer of the two leads', () => {
    const chips = { ...story('Chip shortage runs into March', 'chips'), at: new Date(NOW - hour).toISOString() };
    const cyber = story('Ransomware shuts Kestrel Health clinics for a third day', 'cyber');
    expect(ranked(cyber, chips)).toEqual([chips.headline, cyber.headline]);
  });

  it.each([
    'Students win the Halden hackathon',
    'Five kitchen hacks for a faster dinner',
    // "Cyber" in a product or a sale, and the market's own "zero-day" for same-day options.
    'Tesla recalls Cybertruck over loose trim',
    // (With "robotaxi" in it this one would be a robotics story, rightly; here it is on no theme.)
    'Tesla shows its Cybercab in Austin',
    'Cyber Monday sales hit a record',
    'Zero-day options volume hits a record',
    'Traders pile into zero day options',
    'Growth hacking startup raises funds',
  ])('does not take a word that only looks like one: %s', (headline) => {
    // No theme and no deal in either, and both as new: they stay in the order they came.
    expect(ranked(plain, story(headline, 'lookalike'))).toEqual([plain.headline, headline]);
  });
});
