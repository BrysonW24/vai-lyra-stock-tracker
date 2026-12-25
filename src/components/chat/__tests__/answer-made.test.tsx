// @vitest-environment jsdom
/** The fold under an answer the AI wrote: one "Not checked" line, three numbered steps, and the whole list. */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AnswerMade } from '@/components/chat/AnswerMade';
import { answerMade } from '@/lib/ai/answer-made';

afterEach(cleanup);

const made = answerMade({
  scanned: 61, scanAge: '3 hours ago', book: { where: 'account', given: ['holdings', 'watchlist'], unread: [], withheld: false }, research: ['NVDA'], researchFailed: [],
  trades: 'none', alerts: 'none', recalled: false, limits: false, market: false, guides: false, funds: 'failed', listings: 'read', calendar: 'read', rows: 2,
});

describe('how an answer was made', () => {
  it('carries one Not checked line on the answer itself', () => {
    const { container } = render(<AnswerMade made={made} />);
    expect(container.querySelector('[data-not-checked-line]')?.textContent).toBe('Not checked: Prices and news since the scan, 3 hours ago');
  });

  it('names three steps in order, each with what was done', () => {
    const { container } = render(<AnswerMade made={made} />);
    const steps = [...container.querySelectorAll('ol > li')];
    expect(steps.map((step) => step.querySelector('p')?.textContent)).toEqual(['Lyra read', 'The AI chose', 'Code filled the figures']);
    expect([...steps[0]!.querySelectorAll('ul > li')].map((line) => line.textContent)).toEqual(made.read);
    expect(steps[1]!.textContent).toContain(made.chose);
    expect(steps[2]!.textContent).toContain(made.filled);
  });

  it('lists everything that was not checked, a failed read among it', () => {
    render(<AnswerMade made={made} />);
    const list = within(screen.getByRole('list', { name: 'Not checked' })).getAllByRole('listitem').map((line) => line.textContent);
    expect(list).toEqual(['Prices and news since the scan, 3 hours ago', 'The web', 'Fund filings, which did not load']);
  });

  it('opens from a summary 44 high by its class, closed to start', () => {
    const { container } = render(<AnswerMade made={made} />);
    expect((container.querySelector('details') as HTMLDetailsElement).open).toBe(false);
    expect(container.querySelector('summary')?.textContent).toBe('How this answer was made');
  });
});
