// @vitest-environment jsdom
/**
 * Following the link small-cap research builds: the Paper Bot's draft opens on that company with that
 * many shares, and opening it places nothing. With no name in the address the page is as it always was.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('@/lib/account', () => ({ loadAi: () => ({ provider: 'fixture' }) }));
vi.mock('@/lib/use-universe-search', () => ({ useUniverseSearch: () => [] }));
vi.mock('@/components/Insight', () => ({ Insight: () => null }));

import { PaperBotView } from '../PaperBotView';
import { readPaperBotStart } from '@/lib/trading/paper-bot-link';
import { buildSmallCapResearchBackend } from '@/lib/small-cap-research';
import type { SignalRow } from '@/types/scanner';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function signal(symbol: string): SignalRow {
  return {
    symbol,
    companyName: symbol,
    score: 82,
    scoreDelta: 8,
    status: 'strong_setup',
    actionState: 'buy_review',
    lifecycleState: 'new_signal',
    signalType: 'momentum_recovery',
    scoreBreakdown: { rsiScore: 70, macdScore: 70, priceLocationScore: 70, trendScore: 70, volumeScore: 70 },
    close: 10,
    priceChange1h: 2,
    priceChange1d: 4,
    rsi: 52,
    previousRsi: 49,
    rsiDelta: 3,
    macdHistogram: 0.4,
    previousMacdHistogram: 0.1,
    histDelta: 0.3,
    macdState: 'Improving',
    histogramSlope: 0.3,
    volumeRatio: 2.5,
    distanceFromLow: 12,
    priceVsSma20: 3,
    priceVsSma50: 6,
    priceVsSma200: 10,
    lastAlert: null,
    lastUpdated: '2026-06-17T00:00:00.000Z',
    explanation: { action: 'buy_review', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
    summary: { rsi: '', macd: '', volume: '', trend: '', price: '' },
  };
}

/** Every request the page makes, so a test can say nothing was proposed. */
function serve() {
  const asked: { url: string; method: string }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    asked.push({ url, method: (init?.method ?? 'GET').toUpperCase() });
    if (url === '/api/trading/notifications') return Response.json({ flags: [], channels: [] });
    return new Response(null, { status: 404 });
  }));
  return asked;
}

/** The address as the page receives it. */
const paramsOf = (href: string) => Object.fromEntries(new URL(href, 'https://lyra.test').searchParams);

const field = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;

describe('the Paper Bot opened from a link that names a company', () => {
  it('opens the draft on the company and shares small-cap research put in its link', () => {
    // Every name small-cap research covers, given a strong scan, so the test does not pick the winner.
    const covered = buildSmallCapResearchBackend([]).candidates.map((candidate) => candidate.symbol);
    const offered = buildSmallCapResearchBackend(covered.map(signal)).candidates.filter((candidate) => candidate.paperBot.eligible);
    expect(offered.length).toBeGreaterThan(0);

    for (const candidate of offered) {
      const asked = serve();
      const start = readPaperBotStart(paramsOf(candidate.paperBot.route));
      render(<PaperBotView start={start ?? undefined} />);

      expect(screen.getByRole('heading', { level: 1, name: 'Practice trade' })).toBeTruthy();
      expect(field('Ticker').value).toBe(candidate.symbol);
      expect(field('Shares').value).toBe(String(candidate.paperBot.defaultQuantity));
      // Opening the draft sends nothing to the Paper Bot: no proposal, approval, fill or typed command.
      expect(asked.filter((request) => request.url.startsWith('/api/trading/paper-bot'))).toEqual([]);
      cleanup();
    }
  });

  it('leaves a name it is not offering on the plain page', () => {
    const notOffered = buildSmallCapResearchBackend([]).candidates.find((candidate) => !candidate.paperBot.eligible);
    expect(notOffered).toBeTruthy();
    expect(readPaperBotStart(paramsOf(notOffered!.paperBot.route))).toBeNull();
  });

  it('opens as it always has with no name in the address: the account first, then the ticket with no company picked', () => {
    serve();
    render(<PaperBotView start={readPaperBotStart(paramsOf('/paper-bot?quantity=500')) ?? undefined} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Practice account' })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Ticker' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Propose a practice trade/ }));
    expect(field('Which company?').value).toBe('');
    expect(screen.queryByRole('textbox', { name: 'Shares' })).toBeNull();
  });

  it('lets the person go back from a draft the link opened to their account', () => {
    serve();
    render(<PaperBotView start={{ symbol: 'AMD', quantity: 15 }} />);
    fireEvent.click(screen.getByRole('button', { name: /back/i }));
    expect(screen.getByRole('heading', { level: 1, name: 'Practice account' })).toBeTruthy();
  });
});
