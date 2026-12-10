// @vitest-environment jsdom
/** Row 529: a reader is never shown a UTC time. Their own zone, or Sydney time named, never a bare UTC stamp. */
import { renderToStaticMarkup } from 'react-dom/server';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocalDay, LocalTime } from '@/components/LocalTime';
import { SoloMarketReadView } from '@/components/updates/SoloMarketRead';
import { newsFactsText } from '@/lib/world/news';
import { contextFor } from '@/lib/ai/recommend/notes';
import type { PublishedRead } from '@/lib/updates/store';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const inZone = (timeZone: string) => vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ timeZone } as Intl.ResolvedDateTimeFormatOptions);
const AT = '2026-12-10T02:30:00Z'; // 1:30pm Thursday in Sydney (daylight time)

describe('no reader-facing UTC', () => {
  it('LocalTime paints Sydney time named, then the browser zone, never UTC', async () => {
    const first = renderToStaticMarkup(<LocalTime iso={AT} />);
    expect(first).not.toMatch(/UTC/);
    expect(first).toContain('Sydney time');
    expect(first).toMatch(/1:30\s?pm/i);
    inZone('Pacific/Auckland');
    const { container } = render(<LocalTime iso={AT} />);
    // After the swap it is still labelled, now with the reader's own place name.
    await waitFor(() => expect(container.textContent).toContain('Auckland time'));
    expect(container.textContent).not.toContain('Sydney');
    expect(container.textContent).not.toMatch(/UTC/);
  });

  it('the Solo market read says when it was worked out without UTC', () => {
    const read = { kind: 'market_read', session: '2026-12-09', factsHash: 'h', publishedAt: AT, figures: [], prose: null, proseNote: null, writer: null } as unknown as PublishedRead;
    inZone('Australia/Perth');
    render(<SoloMarketReadView read={read} />);
    expect(screen.getByText(/worked out/).textContent).not.toMatch(/UTC/);
  });

  it('headline context for the AI states Sydney time, not UTC', () => {
    const text = newsFactsText([{ headline: 'Chip stocks rally', source: 'Wire', at: AT, url: 'https://example.com/a' } as never], []);
    expect(text).toContain('1:30 pm Sydney time');
    expect(text).not.toMatch(/\bUTC\b/);
  });

  it('a source day in a context line is the Sydney day', () => {
    const lines = contextFor('rates', [{ theme: 'rates', measure: 'Cash rate', value: 4.1, unit: '%', period: 'Nov 2026', published: '2026-12-09T14:30:00Z', sourceName: 'RBA', sourceUrl: 'https://rba.gov.au' } as never], Date.parse('2026-12-10T00:00:00Z'));
    expect(lines.join(' ')).toContain('10 December');
  });

  it('a day is the reader\'s day, not the UTC day: 21:00Z on 10 Dec is 11 Dec in Sydney and 10 Dec in New York', async () => {
    const instant = '2026-12-10T21:00:00Z';
    inZone('America/New_York');
    // First paint (server and client agree, so no hydration mismatch) is the Sydney day, whatever the browser zone.
    expect(renderToStaticMarkup(<LocalDay iso={instant} />)).toContain('11 Dec 2026');
    const { container } = render(<LocalDay iso={instant} />);
    await waitFor(() => expect(container.textContent).toBe('10 Dec 2026'));
  });

  it('headline times in the grounding name the reader\'s zone when the account has one', () => {
    const item = [{ headline: 'Chip stocks rally', source: 'Wire', at: AT, url: 'https://example.com/a' } as never];
    expect(newsFactsText(item, [], 'America/New_York')).toContain('9:30 pm New York time');
    expect(newsFactsText(item, [])).toContain('1:30 pm Sydney time');
    expect(newsFactsText(item, [], 'Not/AZone')).toContain('Sydney time');
  });
});
