// @vitest-environment jsdom
/**
 * What an offer to try a company with pretend money stands on: a name the reader holds or watches never goes in
 * the address, it is read once, and a second offer followed from the Paper Bot itself opens a new draft.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { MouseEvent, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A followed link does what the router does here: nothing leaves the page, and the test hands over the new address.
vi.mock('next/link', () => ({
  default: ({ href, children, onClick, ...rest }: { href: string; children: ReactNode; onClick?: (event: MouseEvent) => void }) => (
    <a href={href} onClick={(event) => { onClick?.(event); event.preventDefault(); }} {...rest}>{children}</a>
  ),
}));
vi.mock('@/lib/account', () => ({ loadAi: () => ({ provider: 'fixture' }) }));
vi.mock('@/lib/use-universe-search', () => ({ useUniverseSearch: () => [] }));
vi.mock('@/components/Insight', () => ({ Insight: () => null }));

import { PaperBotOfferLink } from '../PaperBotOfferLink';
import { PaperBotView } from '../PaperBotView';
import { paperBotOfferHref, paperBotOpenedFromOffer, readPaperBotStart, takePaperBotOffer } from '@/lib/trading/paper-bot-link';

const asked: string[] = [];
beforeEach(() => {
  asked.length = 0;
  window.sessionStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
    asked.push(String(input));
    return String(input) === '/api/trading/notifications' ? Response.json({ flags: [], channels: [] }) : new Response(null, { status: 404 });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const field = (name: string) => (screen.getByRole('textbox', { name }) as HTMLInputElement).value;
const draft = () => [field('Ticker'), field('Shares')];
const onAccount = () => screen.queryByRole('heading', { level: 1, name: 'Practice account' }) !== null;
const link = (name: string) => screen.getByRole('link', { name });
/** The Paper Bot as the page draws it for this address. */
const at = (href: string) => {
  const params = Object.fromEntries(new URL(href, 'https://lyra.test').searchParams);
  return <PaperBotView start={readPaperBotStart(params) ?? undefined} offered={paperBotOpenedFromOffer(params)} />;
};

describe('an offer from a name the reader holds or watches', () => {
  it('never puts the name or the number in the address', () => {
    for (const symbol of ['CBA.AX', 'BRK.B', 'NVDA']) {
      const href = paperBotOfferHref({ symbol, quantity: 37, fromReadersBook: true });
      expect(href).toBe('/paper-bot?from=offer');
      expect(paperBotOfferHref({ symbol, quantity: 37, fromReadersBook: false })).toContain(encodeURIComponent(symbol));
    }
  });

  it('opens the draft on that name on the next page, once', () => {
    const offered = render(<PaperBotOfferLink symbol="CBA.AX" quantity={37} fromReadersBook>Try CBA</PaperBotOfferLink>);
    const href = link('Try CBA').getAttribute('href')!;
    expect(href).not.toMatch(/CBA|37/);
    fireEvent.click(link('Try CBA'));
    offered.unmount();

    const first = render(at(href));
    expect(draft()).toEqual(['CBA.AX', '37']);
    expect(asked.filter((url) => url.startsWith('/api/trading/paper-bot'))).toEqual([]);
    expect(window.sessionStorage.length).toBe(0);
    first.unmount();

    // The same address again, as a reload or a bookmark: nothing is kept, so the page opens as it always has.
    render(at(href));
    expect(onAccount()).toBe(true);
  });

  it('leaves a kept name alone when the page was not opened from an offer, and drops one that does not hold up', () => {
    window.sessionStorage.setItem('lyra-paper-bot-offer', JSON.stringify({ symbol: 'CBA.AX', quantity: 37 }));
    render(at('/paper-bot'));
    expect(onAccount()).toBe(true);
    for (const bad of ['not json', 'null', '{"symbol":"<script>","quantity":5}', '{"symbol":7}']) {
      window.sessionStorage.setItem('lyra-paper-bot-offer', bad);
      expect(takePaperBotOffer(), bad).toBeNull();
      expect(window.sessionStorage.length).toBe(0);
    }
  });
});

describe('a second link followed from the Paper Bot itself', () => {
  it('opens a new draft when the address names another company, and the account when it names none', () => {
    const page = render(at('/paper-bot?symbol=AMD&quantity=15'));
    expect(draft()).toEqual(['AMD', '15']);
    page.rerender(at('/paper-bot?symbol=BKSY&quantity=10'));
    expect(draft()).toEqual(['BKSY', '10']);
    page.rerender(at('/paper-bot'));
    expect(onAccount()).toBe(true);
  });

  it('opens each offer pressed over the page: a held name, a public one, and the same one again after Back', () => {
    const offers = (
      <>
        <PaperBotOfferLink symbol="CBA.AX" quantity={37} fromReadersBook>Held</PaperBotOfferLink>
        <PaperBotOfferLink symbol="AMD" quantity={15} fromReadersBook={false}>Public</PaperBotOfferLink>
      </>
    );
    const page = render(<>{at('/paper-bot')}{offers}</>);
    const follow = (name: string) => {
      const href = link(name).getAttribute('href')!;
      fireEvent.click(link(name));
      page.rerender(<>{at(href)}{offers}</>);
    };
    expect(onAccount()).toBe(true);

    follow('Held');
    expect(draft()).toEqual(['CBA.AX', '37']);
    expect(window.sessionStorage.length).toBe(0);
    follow('Public');
    expect(draft()).toEqual(['AMD', '15']);

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onAccount()).toBe(true);
    follow('Public');
    expect(draft()).toEqual(['AMD', '15']);

    follow('Held');
    expect(draft()).toEqual(['CBA.AX', '37']);
    expect(asked.filter((url) => url.startsWith('/api/trading/paper-bot'))).toEqual([]);
  });
});
