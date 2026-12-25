// @vitest-environment jsdom
/** "How you pick a name" as onboarding-strategy.html draws it: its questions, the match, All seven. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <a href={href} className={className}>{children}</a>,
}));

import { StrategyPicker, type StrategyValue } from '@/components/onboarding/StrategyPicker';
import type { HoldTime } from '@/lib/hold-time';
import type { RiskComfort } from '@/lib/onboarding';

afterEach(cleanup);

/** The page's part: it holds the answer, and Next saves whatever it holds at that moment. */
function Page({ onNext, riskComfort, hold, beginner }: { onNext: (value: StrategyValue) => void; riskComfort?: RiskComfort; hold?: HoldTime; beginner?: boolean }) {
  const [value, setValue] = useState<StrategyValue>({ strategyId: 'momentum-recovery', overrides: {} });
  return <StrategyPicker value={value} onChange={setValue} onNext={() => onNext(value)} onClose={() => {}} riskComfort={riskComfort} hold={hold} beginner={beginner} hasSavedStrategy={false} />;
}

const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
/** Each row's tile icon: the row's first child is its 36px tile. */
const tiles = () => [...document.querySelectorAll('ul button > :first-child > svg')];
const icons = () => tiles().map((svg) => [...svg.classList].find((name) => name.startsWith('lucide-')));
const lines = () => [...document.querySelectorAll('ul button')].map((row) => [...row.querySelectorAll('span.block')].map((line) => line.textContent));
const source = () => document.querySelector('a[href="/account/how-it-works"]')?.parentElement?.textContent?.replace(/\u00a0/g, ' ');

function answerAll() {
  tap(/^A few months/);
  tap('Some');
}

describe('its questions', () => {
  it('asks how long, with a picture on each answer, then how much volatility', () => {
    render(<Page onNext={() => {}} />);
    expect(screen.getByRole('heading', { level: 1, name: 'How long do you hold?' })).toBeTruthy();
    expect(screen.getByText('How you pick a name · Question 1 of 2')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
    expect(lines()).toEqual([['Years', 'Buy and leave it'], ['A few months', 'Ride a move'], ['Days', 'In and out'], ['Not sure yet']]);
    expect(document.querySelectorAll('ul button svg[data-hold]')).toHaveLength(3);

    tap(/^A few months/);
    expect(screen.getByText('How you pick a name · Question 2 of 2')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'How much volatility?' })).toBeTruthy();
    // A little, Some, A lot: one ring, small to large.
    const rings = tiles().map((svg) => [...svg.querySelectorAll('circle')].map((c) => c.getAttribute('r')));
    expect(rings).toEqual([['2'], ['6'], ['10']]);
  });

  it('never asks risk: the first-run answer feeds the match', () => {
    for (const [risk, match] of [[undefined, 'Oversold Recovery'], ['conservative', 'Trend Continuation'], ['experimental', 'Breakout Watch']] as const) {
      render(<Page onNext={() => {}} riskComfort={risk} />);
      expect(screen.queryByRole('button', { name: 'Cautious' })).toBeNull();
      tap(/^A few months/);
      expect(screen.queryByRole('button', { name: 'Cautious' })).toBeNull();
      tap('Some');
      expect(screen.getByRole('heading', { level: 1, name: match })).toBeTruthy();
      cleanup();
    }
  });

  it('asks only the volatility of a reader who has said how long they hold, and that answer feeds the match', () => {
    for (const [hold, beginner, match] of [
      ['years', false, 'Trend Continuation'], ['months', false, 'Oversold Recovery'], ['days', false, 'Breakout Watch'],
      // Someone new is never matched to the set for active traders.
      ['days', true, 'Oversold Recovery'], ['unsure', false, 'Oversold Recovery'],
    ] as const) {
      render(<Page onNext={() => {}} hold={hold} beginner={beginner} />);
      expect(screen.getByText('How you pick a name · Question 1 of 1')).toBeTruthy();
      tap('Some');
      expect(screen.getByRole('heading', { level: 1, name: match }), `${hold}, new: ${beginner}`).toBeTruthy();
      cleanup();
    }
  });

  it('marks no picture for an approach saved in the old words', () => {
    render(<StrategyPicker value={{ strategyId: 'trend-continuation', overrides: { approach: 'compound', growth: 'steady' } }}
      onChange={() => {}} onClose={() => {}} onNext={() => {}} hasSavedStrategy />);
    expect(screen.getByRole('heading', { level: 1, name: 'How long do you hold?' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Years/ }).getAttribute('aria-pressed')).toBe('false');
  });

  it('marks an answer with the kit\'s 24px pick mark', () => {
    render(<Page onNext={() => {}} />);
    tap(/^A few months/);
    tap('Back');
    const mark = [...screen.getByRole('button', { name: /^A few months/ }).querySelectorAll('span[aria-hidden]')].at(-1);
    expect(mark?.className).toContain('h-[24px] w-[24px]');
    expect(mark?.className).toContain('border-[1.5px]');
    expect(mark?.querySelector('svg')?.getAttribute('stroke-width')).toBe('3');
  });
});

describe('the match', () => {
  it('has no Close, then Fits, Track record and See all seven, and Use this', () => {
    render(<Page onNext={() => {}} />);
    answerAll();
    expect(screen.getByText('Your match')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Oversold Recovery' })).toBeTruthy();
    expect(screen.getByText('How you pick a name · done')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    expect(screen.getByText('A beaten-down share that is starting to turn back up.')).toBeTruthy();
    const rows = [...document.querySelectorAll('ul > li')].map((row) => row.textContent);
    expect(rows).toEqual(['FitsBalanced', 'Track recordNot measured yet', 'See all seven']);
    expect(screen.getByText('Not measured yet').className).toContain('text-body');
    // The plain line under the name says what it looks for; the rules in figures are not repeated here.
    expect(screen.queryByText('What it looks for')).toBeNull();
    expect(screen.getByRole('button', { name: 'Use this' })).toBeTruthy();
    expect(source()).toBe('Research, not advice · Change it any time · How it works');
  });
});

describe('All seven', () => {
  it('opens with Back, its title and "Tap one to use it", and lists each set with a short line', () => {
    render(<Page onNext={() => {}} />);
    answerAll();
    tap('See all seven');
    expect(screen.getByRole('heading', { level: 1, name: 'All seven' })).toBeTruthy();
    expect(screen.getByText('Tap one to use it')).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Use this' })).toBeNull();
    expect(lines()).toEqual([
      ['Oversold Recovery', 'Beaten down, starting to turn'],
      ['Oversold Bounce', 'Sold off hard, may snap back'],
      ['Trend Continuation', 'Climbing steadily'],
      ['Breakout Watch', 'Coiling near a key level'],
      ['Overextended Risk', 'Run too hot: a caution flag'],
      ['High score, flat momentum', 'Scores well, but momentum is flat'],
      ['High Hype, Low Confirmation', 'High score, but trend and volume do not back it yet'],
    ]);
    expect(icons()).toEqual(['lucide-trending-up', 'lucide-zap', 'lucide-waves', 'lucide-target', 'lucide-shield', 'lucide-gauge', 'lucide-flask-conical']);
    const list = within(document.querySelector('ul')!);
    expect(list.getAllByRole('button').filter((row) => row.getAttribute('aria-pressed') === 'true').map((row) => row.textContent)).toEqual(['Oversold RecoveryBeaten down, starting to turn']);
    expect(source()).toBe('Research, not advice · How it works');
  });

  it('uses a set on one tap, with the answers given', () => {
    const onNext = vi.fn();
    render(<Page onNext={onNext} />);
    answerAll();
    tap('See all seven');
    fireEvent.click(screen.getByRole('button', { name: /^Oversold Bounce/ }));
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledWith({ strategyId: 'oversold-bounce', overrides: { approach: 'waves', growth: 'moderate' } });
  });

  it('Back returns to the match', () => {
    render(<Page onNext={() => {}} />);
    answerAll();
    tap('See all seven');
    tap('Back');
    expect(screen.getByRole('heading', { level: 1, name: 'Oversold Recovery' })).toBeTruthy();
  });
});

describe('High score, flat momentum (ruling, 21 Dec)', () => {
  const LINE = 'Scores well, but momentum is flat.';

  it('says one line on every screen of setup: the full run\'s list, All seven and its own match', () => {
    // The full run's strategy step, where the cards sit under Advanced.
    render(<StrategyPicker value={{ strategyId: 'earnings-caution', overrides: {} }} onChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /^Advanced/ }));
    expect(screen.getByRole('button', { name: /^High score, flat momentum/ }).textContent).toContain(LINE);
    cleanup();

    // Change my setup, with this set saved: its own match, then All seven.
    function Saved() {
      const [value, setValue] = useState<StrategyValue>({ strategyId: 'earnings-caution', overrides: {} });
      return <StrategyPicker value={value} onChange={setValue} onNext={() => {}} onClose={() => {}} hasSavedStrategy />;
    }
    render(<Saved />);
    fireEvent.click(screen.getByRole('button', { name: /^Current choice/ }));
    expect(screen.getByText('Your choice')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'High score, flat momentum' })).toBeTruthy();
    expect(screen.getByText(LINE)).toBeTruthy();
    tap('See all seven');
    expect(lines().find(([name]) => name === 'High score, flat momentum')).toEqual(['High score, flat momentum', LINE.slice(0, -1)]);
    expect(document.body.textContent).not.toMatch(/barely moving|gone flat|RSI moving/);
  });
});

