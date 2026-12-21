// @vitest-environment jsdom
/**
 * Rows 614 and 582: the controls still under 44px on a touch screen after #593 and #603, from the
 * dark walk with touch on (V9-D020 to D026) and the /subscribe recheck. Each is a link inside a
 * paragraph, list item or table cell, where the global coarse-pointer hit area does not reach, or a
 * subscribe button whose box came to 41-43px. Each is rendered and its classes read.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthForm } from '@/components/auth/AuthForm';
import { BriefingBody, BriefingView } from '@/components/briefing/BriefingView';
import { NextBestActions } from '@/components/NextBestActions';
import { SubscribeForm } from '@/components/subscribe/SubscribeForm';
import { NextCatalyst } from '@/components/tickers/TickerInsightsPanel';
import { TrackRecordLink } from '@/components/track-record/TrackRecordLink';
import SupportPage from '@/app/support/page';
import TermsPage from '@/app/terms/page';
import { briefingFromRow, type Briefing } from '@/lib/briefing';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
// A build with accounts, signed out, so /support draws its "Signed out?" notice and that link is measured too.
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createSupabaseBrowserClient: () => ({ auth: { signUp: vi.fn(), signInWithPassword: vi.fn(), getSession: async () => ({ data: { session: null } }) } }),
}));

afterEach(cleanup);

/** A touch screen gives this element a 44px target: the TAP box or the TAP_INLINE padding. */
function reaches44OnTouch(el: Element | null): boolean {
  expect(el).not.toBeNull();
  const classes = Array.from(el!.classList);
  // A 52px row at every width (the legal pages' lists, as legal-page.html draws them) clears 44 on touch
  // too, but only as a row: a box (min-height does nothing on an inline link) with no other min-h class
  // that could lower it.
  const row52 =
    classes.includes('min-h-[52px]') &&
    classes.some((c) => ['flex', 'inline-flex', 'block', 'inline-block', 'grid'].includes(c)) &&
    classes.every((c) => c === 'min-h-[52px]' || !/(^|:)min-h-/.test(c));
  // The kit's own link inside a line (Notice, SourceLine) carries TAP_INLINE's padding at every width, as
  // an inline-block with no other vertical padding that could undo it.
  const kitLink =
    classes.includes('inline-block') &&
    classes.includes('py-[calc((44px-1lh)/2)]') &&
    classes.every((c) => c === 'py-[calc((44px-1lh)/2)]' || !/(^|:)p[ytb]?-/.test(c));
  return (
    kitLink ||
    classes.includes('[@media(pointer:coarse)]:min-h-11') ||
    classes.includes('[@media(pointer:coarse)]:py-[calc((44px-1lh)/2)]') ||
    row52
  );
}

function briefing(): Briefing {
  return briefingFromRow({
    finished_at: '2026-11-19T09:40:00Z',
    payload: {
      date: '2026-11-19',
      items: [
        {
          headline: 'Nebius signs a data centre lease',
          theme: 'semiconductors',
          desk: 'news',
          listed: false,
          what_happened: 'It signed.',
          why_it_matters: 'It matters.',
          risks: 'Timing was not given.',
          sources: [{ label: 'Nebius release', url: 'https://news.example/nebius' }],
        },
      ],
    },
  })!;
}

describe('links that the global hit area skips get their own (row 614)', () => {
  it('briefing and updates source links', () => {
    render(<BriefingBody briefing={briefing()} />);
    expect(reaches44OnTouch(screen.getByRole('link', { name: /Nebius release/ }))).toBe(true);
  });

  it('the briefing\'s way to Updates, the kit\'s wide button: 44px at every width', () => {
    const book = { signedIn: false, symbols: [] } as unknown as Parameters<typeof BriefingView>[0]['book'];
    const { container } = render(<BriefingView briefings={[]} source="none" book={book} />);
    const classes = Array.from(container.querySelector('a[href="/updates"]')!.classList);
    expect(classes).toEqual(expect.arrayContaining(['inline-flex', 'min-h-11']));
    expect(classes.filter((c) => /:min-h-/.test(c))).toEqual([]);
  });

  it('"Open the calendar" on a stock page', () => {
    render(<NextCatalyst symbol="NVDA" events={[]} eventsSource="live" pageMode="supabase" />);
    expect(reaches44OnTouch(screen.getByRole('link', { name: 'Open the calendar' }))).toBe(true);
  });

  it('"How past signals turned out" on a touch screen at any width', () => {
    const { container } = render(<TrackRecordLink />);
    expect(reaches44OnTouch(container.querySelector('a'))).toBe(true);
  });

  it('the other way in under each auth form is a full-height button at every width', () => {
    // 52px since the auth forms took the renders' block buttons (auth-sign-in.html): above the 44px floor.
    render(<AuthForm mode="login" />);
    expect(screen.getByRole('link', { name: 'Create an account' }).classList.contains('min-h-[52px]')).toBe(true);
    cleanup();
    render(<AuthForm mode="signup" />);
    expect(screen.getByRole('link', { name: 'I have an account' }).classList.contains('min-h-[52px]')).toBe(true);
  });

  it("Today's action link (\"Portfolio\")", () => {
    const { container } = render(<NextBestActions signals={[]} portfolio={[]} watchlist={[]} report />);
    const links = Array.from(container.querySelectorAll('a[href]'));
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(reaches44OnTouch(link), link.textContent ?? '').toBe(true);
  });

  it('every inline link on /support and /terms', () => {
    for (const Page of [SupportPage, TermsPage]) {
      const { container } = render(<Page />);
      const inline = Array.from(container.querySelectorAll('p a, li a, td a'));
      expect(inline.length).toBeGreaterThan(0);
      for (const link of inline) expect(reaches44OnTouch(link), link.textContent ?? '').toBe(true);
      cleanup();
    }
  });
});

describe('the subscribe form choices and button are 44px boxes (row 582)', () => {
  // Since /subscribe moved to the kit, the choices are on the third of three short screens: each is a
  // whole 56px row (the radio's label), and the send button is the kit's 52px block button.
  it('Telegram, Email and the submit button are at least 44px', () => {
    render(<SubscribeForm telegram email live />);
    fireEvent.click(screen.getByRole('button', { name: 'Get the briefing' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    for (const name of [/telegram/i, /email/i]) {
      expect(screen.getByRole('radio', { name }).closest('label')!.className.split(/\s+/)).toContain('min-h-[56px]');
    }
    expect(screen.getByRole('button', { name: /continue to telegram|send me the briefing/i }).className.split(/\s+/)).toContain('min-h-[52px]');
  });
});
