import { describe, expect, it, vi } from 'vitest';
import { collectWorldEventCandidates, gdeltLinks, publisherMetadata, wikipediaLinks } from '../world-event-links';
import { ingestWorldEvents } from '../world-events';

const now = new Date('2026-12-13T02:00:00Z');
const reuters = 'https://www.reuters.com/world/trade-pact';
const ap = 'https://apnews.com/article/trade-pact';
const article = (title: string, published = '2026-12-12T21:00:00Z') =>
  `<html><head><meta property="og:title" content="${title}"><meta property="article:published_time" content="${published}"></head><body>ignored article body</body></html>`;

function sources(options: { gdelt?: string[]; wiki?: string[]; apTitle?: string; apPublished?: string; reutersPublished?: string } = {}) {
  const calls: string[] = [];
  const page = (url: string, html: string) => {
    const response = new Response(html, { headers: { 'content-type': 'text/html' } });
    Object.defineProperty(response, 'url', { value: url });
    return response;
  };
  const fetcher = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    if (url.startsWith('https://api.gdeltproject.org/')) return new Response(JSON.stringify({ articles: (options.gdelt ?? [reuters]).map((link) => ({ url: link, seendate: '2026-12-13T01:59:00Z' })) }), { headers: { 'content-type': 'application/json' } });
    if (url.startsWith('https://en.wikipedia.org/w/api.php')) return new Response(JSON.stringify({ parse: { externallinks: options.wiki ?? [ap] } }), { headers: { 'content-type': 'application/json' } });
    if (url.startsWith(reuters)) return page(url, article('Country signs new trade pact', options.reutersPublished));
    if (url === ap) return page(url, article(options.apTitle ?? 'Country signs new trade pact.', options.apPublished));
    throw new Error(`unexpected source ${url}`);
  });
  return { fetcher: fetcher as typeof fetch, calls };
}

describe('GDELT and Wikipedia link-only world-event adapters', () => {
  it('uses the two indexes for discovery, but only original independent publisher pages for the claim and time', async () => {
    const { fetcher, calls } = sources();
    const candidates = await collectWorldEventCandidates(now, fetcher);
    expect(candidates).toHaveLength(1);
    expect(ingestWorldEvents(candidates, now)).toHaveLength(1);
    expect(candidates[0]!.origins.map((source) => source.originalUrl).sort()).toEqual([ap, reuters].sort());
    expect(candidates[0]!.origins.every((source) => source.publishedAt === '2026-12-12T21:00:00.000Z')).toBe(true);
    expect(calls.filter((url) => url.startsWith('https://en.wikipedia.org/w/api.php'))).toHaveLength(2);
    expect(calls).toHaveLength(5); // one GDELT, two daily Wikipedia, two publisher metadata reads
  });

  it('counts a GDELT and Wikipedia citation of the same outlet as one source', async () => {
    const { fetcher } = sources({ wiki: [reuters] });
    expect(await collectWorldEventCandidates(now, fetcher)).toEqual([]);
  });

  it('keeps Wikipedia discovery in the bounded publisher-read budget after a full GDELT list', async () => {
    const { fetcher, calls } = sources({ gdelt: Array.from({ length: 25 }, (_, index) => `${reuters}-${index}`) });
    expect(await collectWorldEventCandidates(now, fetcher)).toHaveLength(1);
    expect(calls).toContain(ap);
    expect(calls.filter((url) => url.startsWith(reuters))).toHaveLength(6);
  });

  it('withholds when publisher headlines do not make the same exact claim', async () => {
    const { fetcher } = sources({ apTitle: 'Parliament debates a separate bill' });
    expect(await collectWorldEventCandidates(now, fetcher)).toEqual([]);
  });

  it('never substitutes GDELT seen time or the Wikipedia event day for missing publisher time', async () => {
    const { fetcher } = sources({ apPublished: '' });
    expect(await collectWorldEventCandidates(now, fetcher)).toEqual([]);
  });

  it('rejects unknown outlet links, invented metadata, and a timestamp with no timezone', () => {
    expect(gdeltLinks({ articles: [{ url: 'https://example.com/story' }, { url: reuters }] })).toEqual([reuters]);
    expect(wikipediaLinks({ parse: { externallinks: [{ '*': ap }, 'http://apnews.com/article/unsafe'] } })).toEqual([ap]);
    expect(publisherMetadata(article('Title', '2026-12-12T21:00:00'), reuters, now.toISOString())).toBeNull();
    expect(publisherMetadata(article('Title'), 'https://example.com/story', now.toISOString())).toBeNull();
  });
});
