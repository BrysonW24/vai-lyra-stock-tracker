// @vitest-environment jsdom
/** Row 635: the source count a reader is shown is the registry the scout actually reads. */
import { cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, expect, it } from 'vitest';
import { HowLyraWorks } from '@/components/HowLyraWorks';

afterEach(cleanup);

it('says how many free feeds the scout asks, counted from the registry', () => {
  const rows = readFileSync('content/scout-sources.jsonl', 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { kind: string });
  const feeds = rows.filter((row) => row.kind === 'rss').length;
  const shown = render(<HowLyraWorks />).container.textContent?.replace(/\s+/g, ' ');
  expect(shown).toContain(`The scout asks ${feeds} free news feeds, plus Finnhub where its free key is set`);
  expect(shown).not.toContain('~100 sources');
});
