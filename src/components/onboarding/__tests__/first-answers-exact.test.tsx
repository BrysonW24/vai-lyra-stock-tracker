// @vitest-environment jsdom
// The first-run questions as onboarding.html draws them (Lyra-check-b's walk, 20 Dec).

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInitialOnboardingState, type OnboardingState } from '@/lib/onboarding';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
// The real box looks names up as you type; here only its place on the screen matters.
vi.mock('@/components/onboarding/TickerLookupInput', () => ({
  TickerLookupInput: ({ placeholder }: { placeholder?: string }) => <input aria-label="Ticker or company name" placeholder={placeholder} />,
}));

import { FirstAnswers } from '../FirstAnswers';

afterEach(cleanup);

function at(first: number, change: Partial<OnboardingState> = {}, device = true) {
  const state: OnboardingState = { ...createInitialOnboardingState('full_setup'), firstQuestion: first, ...change };
  render(
    <FirstAnswers state={state} update={() => {}} held={null} busy={false} device={device} error={null}
      back={() => {}} finish={() => {}} skipSetup={() => {}} />,
  );
}
// The kit keeps the last two words of a line together with a no-break space.
const plain = (text: string | null | undefined) => text?.replace(/\u00a0/g, ' ') ?? null;
const footLine = () => plain(document.querySelector('footer p')?.textContent);
/** Each sentence is its own line (lyra-ux/PATTERNS.md): one block per sentence. */
const footLines = () => [...document.querySelectorAll('footer p > span')].map((line) => plain(line.textContent));
const sub = () => plain(document.querySelector('section h1 ~ p')?.textContent);
const radioText = (name: RegExp) => screen.getByRole('radio', { name }).textContent;

describe('the strip that says answers are kept on this device', () => {
  it('is inside the column that is one screen tall, so the last button keeps the space under it', () => {
    const state: OnboardingState = { ...createInitialOnboardingState('full_setup'), firstQuestion: 0 };
    const { container } = render(
      <FirstAnswers state={state} update={() => {}} held={null} busy={false} device error={null} visitor
        notice={<p data-strip>You are not signed in.</p>} back={() => {}} finish={() => {}} skipSetup={() => {}} />,
    );
    const column = container.querySelector('[data-setup-column]');
    expect(column?.className).toContain('min-h-[100dvh]');
    expect(column?.querySelector('[data-strip]')).not.toBeNull();
    // Nothing of it is left above the column, where it added its height to the page.
    expect(container.querySelector('main')?.firstElementChild?.querySelector('[data-setup-column]')).toBe(column);
    // It comes before the question's header.
    expect(column?.firstElementChild?.querySelector('[data-strip]')).not.toBeNull();
  });
});

describe('the muted line sits only where the render draws one', () => {
  it('the first question: "Saved on this device" on Solo, with no Skip setup', () => {
    at(0);
    expect(footLine()).toBe('Saved on this device · How it works');
    expect(screen.queryByRole('button', { name: 'Skip setup' })).toBeNull();
  });

  it('an account keeps Skip setup, as setup is required for it', () => {
    at(0, {}, false);
    expect(footLine()).toBe('Saved to your account · How it works');
    expect(screen.getByRole('button', { name: 'Skip setup' })).toBeTruthy();
  });

  it('an answered question shows the hint in its place', () => {
    at(0, { profile: { tradedBefore: 'yes', experienceLevel: 'intermediate' } });
    expect(footLine()).toBe('Tap another answer to change it.');
    expect(screen.queryByRole('link', { name: 'How it works' })).toBeNull();
  });

  it('questions 2 to 7 have none', () => {
    for (const first of [1, 2, 3, 4, 5, 6]) {
      at(first);
      expect(footLine()).toBeNull();
      cleanup();
    }
  });
});

describe('How much risk?', () => {
  it('says what the answer sets, and before one is chosen every answer shows its levels', () => {
    at(4);
    expect(screen.getByText('This sets when Lyra flags a holding for review.')).toBeTruthy();
    for (const name of [/^Conservative/, /^Balanced/, /^Aggressive/, /^Experimental/]) {
      expect(radioText(name)).toMatch(/Lyra flags a holding at an? \d+% fall or an? \d+% gain/);
    }
    expect(radioText(/^Balanced/)).toBe('BalancedLyra flags a holding at an 8% fall or an 18% gain.');
  });

  it('the chosen answer shows its levels, with "an 8%" said as it sounds', () => {
    at(4, { profile: { riskComfort: 'balanced' } });
    expect(radioText(/^Balanced/)).toBe('BalancedLyra flags a holding at an 8% fall or an 18% gain.');
    expect(radioText(/^Conservative/)).toBe('Conservative');
  });

  it('Experimental says it uses Balanced\'s levels', () => {
    at(4, { profile: { riskComfort: 'experimental' } });
    expect(radioText(/^Experimental/)).toBe('ExperimentalLyra flags a holding at an 8% fall or an 18% gain, the same as Balanced.');
  });

  it('the answer marks are the kit\'s 24px circles', () => {
    at(4, { profile: { riskComfort: 'balanced' } });
    const mark = screen.getByRole('radio', { name: /^Balanced/ }).lastElementChild!;
    expect(mark.className).toContain('h-[24px]');
    expect(mark.className).toContain('border-[1.5px]');
    expect(mark.className).toContain('rounded-full');
  });
});

describe('the answers carry the render\'s icons', () => {
  const icon = (name: RegExp) => screen.getByRole('radio', { name }).querySelector('svg')?.getAttribute('class');

  it('risk: a shield, a scale, a bolt and a flask', () => {
    at(4);
    expect(icon(/^Conservative/)).toContain('lucide-shield');
    expect(icon(/^Balanced/)).toContain('lucide-scale');
    expect(icon(/^Aggressive/)).toContain('lucide-zap');
    expect(icon(/^Experimental/)).toContain('lucide-flask-conical');
  });

  it('experience: one, two or three solid bars', () => {
    at(0);
    const faded = (name: RegExp) => screen.getByRole('radio', { name }).querySelectorAll('svg path[opacity]').length;
    expect([faded(/^Beginner/), faded(/^Intermediate/), faded(/^Advanced/)]).toEqual([2, 1, 0]);
  });
});

describe('Which company sizes?', () => {
  it('reads "Pick any. None picked means every size." and keeps Penny apart from Micro', () => {
    at(5);
    expect(sub()).toBe('Pick any. None picked means every size.');
    const rows = screen.getAllByRole('checkbox');
    expect(rows.map((row) => row.firstElementChild?.nextElementSibling?.firstChild?.textContent)).toEqual(['Penny', 'Micro', 'Small', 'Mid', 'Large', 'Mega']);
    expect(rows[0].lastElementChild!.className).toContain('rounded-[7px]');
  });
});

describe('What will you watch?', () => {
  it('empty: the notice, and Continue as the quiet button', () => {
    at(6);
    const notice = plain(screen.getByRole('status').textContent);
    expect(notice).toContain('No names yet.');
    expect(notice).toContain('Add one, or tap Skip.');
    const next = screen.getByRole('button', { name: 'Continue' });
    expect(next.className).toContain('border-line-strong');
    expect(next.className).not.toContain('lyra-brand-gradient');
  });

  it('Continue on an empty list marks the step skipped and moves on to what you own', () => {
    const update = vi.fn();
    const state: OnboardingState = { ...createInitialOnboardingState('full_setup'), firstQuestion: 6 };
    render(
      <FirstAnswers state={state} update={update} held={null} busy={false} device error={null}
        back={() => {}} finish={() => {}} skipSetup={() => {}} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const next = update.mock.calls.at(-1)![0] as OnboardingState;
    expect(next.watchlist).toEqual([]);
    expect(next.skipped).toContain('watchlist');
    expect(next.completedSteps).not.toContain(4);
    expect(next.firstQuestion).toBe(7);
  });

  it('with a name, Continue is the main button again', () => {
    at(6, { watchlist: [{ symbol: 'AMD', alertPcts: [5] }] as OnboardingState['watchlist'] });
    expect(screen.getByRole('button', { name: 'Continue' }).className).toContain('lyra-brand-gradient');
  });
});

describe('What do you own?', () => {
  it('reads "Add one holding now. The rest can wait." and names the box Ticker', () => {
    at(7);
    expect(sub()).toBe('Add one holding now. The rest can wait.');
    expect(screen.getByText('Ticker')).toBeTruthy();
    expect(footLine()).toBe('No price? Leave it blank. Saved on this device · How it works');
    expect(footLines()).toEqual(['No price?', 'Leave it blank.', 'Saved on this device · How it works']);
  });

  it('a chosen holding keeps the Ticker label, with 48px boxes under it', () => {
    at(7, { portfolio: [{ symbol: 'NVDA', name: 'NVIDIA' }] as OnboardingState['portfolio'] });
    expect(screen.getByText('Ticker')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Shares of NVDA' }).className).toContain('min-h-[48px]');
    expect(screen.getByRole('button', { name: 'Add another' })).toBeTruthy();
  });
});

describe('Solo, after the last question', () => {
  it('says what an account adds, under its own label, in lines that are true today', () => {
    at(8);
    expect(screen.getByRole('heading', { name: /Solo cannot message you/ })).toBeTruthy();
    expect(screen.getByText('It runs on this device only.')).toBeTruthy();
    expect(screen.getByText('A free account adds').className).toContain('uppercase');
    const list = document.querySelector('section ul')!.textContent;
    expect(list).toContain('TelegramAlerts on your names, and a summary each morning');
    expect(list).toContain('This phonePush alerts when you turn them on');
    // The founder's line waits until the reads are switched on for accounts.
    expect(list).not.toContain('A morning and evening read');
    expect(screen.getByRole('link', { name: 'Open Lyra with accounts' }).className).toContain('min-h-[52px]');
  });
});
