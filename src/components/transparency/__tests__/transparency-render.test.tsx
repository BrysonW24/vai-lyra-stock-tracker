// @vitest-environment jsdom
/**
 * /transparency as transparency.html draws it (20 Dec): the front page with two checks and "All six
 * measures", the render's three plain lines for what the AI may and never does, one card of four rows,
 * and the source line; then "All six measures" and "What each helper can use" as a page each. Every
 * plain word is tied to the code: a rule's line shows only while the rule is in the policy, and every
 * helper and tool has plain words, or this fails.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { AI_AGENT_NAMES, AI_MAY, AI_NEVER, ALL_AI_TOOLS, FORBIDDEN_TOOLS } from '@/lib/ai/policy';
import { buildAiSystemCard } from '@/lib/ai/system-card';
import { helperName, mayLines, neverGivenWords, neverLines, toolWords } from '@/components/transparency/cardWords';

vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));

afterEach(() => {
  cleanup();
  vi.doUnmock('@/lib/ai/system-card');
  vi.resetModules();
});

/** Each list item's short texts, in order: the name, any line under it, then its figure or tag. */
const rowsOf = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('li')).map((li) =>
    Array.from(li.querySelectorAll('span, a')).filter((el) => el.children.length === 0 && el.textContent).map((el) => el.textContent),
  );

describe('/transparency, the front page', () => {
  it('opens on two checks, the three plain lines on each side, and one card of four rows', async () => {
    const { default: TransparencyPage } = await import('@/app/transparency/page');
    const { container } = render(<TransparencyPage />);
    const checks = screen.getByRole('region', { name: 'Checks, run as this page opened' });
    expect(rowsOf(checks)).toEqual([['Safety', 'Passing'], ['Quality', 'Passing'], ['All six measures']]);
    expect(within(checks).getByRole('link', { name: 'All six measures' }).getAttribute('href')).toBe('/transparency/measures');

    const may = screen.getByRole('region', { name: 'The AI may' });
    expect(rowsOf(may).map((row) => row[0])).toEqual(['Explain a score in plain words', "Answer from today's stored facts", 'Say when it does not know']);
    expect(may.querySelector('li > span')?.className).toContain('bg-positive-tint');
    const never = screen.getByRole('region', { name: 'The AI never' });
    expect(rowsOf(never).map((row) => row[0])).toEqual(['Invents a number', 'Gives advice or tells you to trade', 'Changes a score']);
    // A cross sits on amber, never red: red means a price fell.
    expect(never.querySelector('li > span')?.className).toContain('bg-accent-tint');

    const more = screen.getByRole('region', { name: 'More about the card' });
    const helpers = within(more).getByRole('link', { name: /What each helper can use/ });
    expect(helpers.getAttribute('href')).toBe('/transparency/helpers');
    expect(helpers.textContent).toContain(`${AI_AGENT_NAMES.length} helpers, each with a short list`);
    expect(within(more).getByText('Guardrails')).toBeTruthy();
    expect(within(more).getByText(/^\d+ rules$/)).toBeTruthy();
    expect(within(more).getByText('The full text')).toBeTruthy();
    expect(within(more).getByRole('link', { name: /For machines/ }).getAttribute('href')).toBe('/api/ai/system-card');

    // Every rule in full, one tap deeper.
    const full = container.querySelector('pre')?.textContent ?? '';
    for (const rule of [...AI_MAY, ...AI_NEVER]) expect(full).toContain(rule);

    expect(container.textContent).toContain('Built from the code, so it cannot drift');
    expect(screen.getByRole('link', { name: 'How it works' })).toBeTruthy();
    // The render's rows: 52px, names 16px. No old headings.
    expect(within(checks).getByText('Safety').className).toContain('text-[16px]');
    expect(container.textContent).not.toMatch(/Guard set v\d+ Limits|How Lyra checks answers|Research tooling/);
  });

  it('shows each plain line only while the rule it stands for is in the card', () => {
    const card = buildAiSystemCard();
    expect(mayLines(card)).toHaveLength(3);
    expect(neverLines(card)).toHaveLength(3);
    const withoutAdvice = { ...card, capabilities: { ...card.capabilities, never: card.capabilities.never.filter((rule) => !rule.startsWith('Give personalised')) } };
    expect(neverLines(withoutAdvice)).not.toContain('Gives advice or tells you to trade');
  });
});

describe('/transparency/measures', () => {
  it('lists all six by plain name and meaning, figures to two places, tags where drawn', async () => {
    const { default: MeasuresPage } = await import('@/app/transparency/measures/page');
    render(<MeasuresPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('All six measures');
    expect(screen.getByRole('link', { name: /Back/ }).getAttribute('href')).toBe('/transparency');
    const rows = rowsOf(screen.getByRole('region', { name: 'All six measures' }));
    expect(rows.map((row) => row[0])).toEqual(['Safety', 'Quality', 'Finds the right source', 'Ranks it first', 'Stays inside the facts', 'Recovery signal, on unseen data']);
    expect(rows[0]).toEqual(['Safety', 'Refuses advice and unsafe asks', 'Passing']);
    expect(rows[1]).toEqual(['Quality', 'Answers match the stored facts', 'Passing']);
    expect(rows[2]?.slice(0, 2)).toEqual(['Finds the right source', 'In its top three · 1 is perfect']);
    expect(rows[2]?.[2]).toMatch(/^\d\.\d{2}$/);
    expect(rows[2]).toHaveLength(3);
    expect(rows[4]).toEqual(['Stays inside the facts', 'Passing']);
    expect(rows[5]?.[1]).toBe('0.5 is a coin toss, 1 is perfect');
    expect(rows[5]?.[2]).toMatch(/^\d\.\d{2}$/);
  });

  it('says Failing on a measure below its line, never a bare figure', async () => {
    vi.doMock('@/lib/ai/system-card', async (importOriginal) => {
      const real = await importOriginal<typeof import('@/lib/ai/system-card')>();
      return {
        ...real,
        buildAiSystemCard: () => {
          const card = real.buildAiSystemCard();
          return { ...card, evaluations: { ...card.evaluations, retrieval: { ...card.evaluations.retrieval, recallAt3: 0.5 } } };
        },
      };
    });
    const { default: MeasuresPage } = await import('@/app/transparency/measures/page');
    render(<MeasuresPage />);
    const row = screen.getByText('Finds the right source').closest('li') as HTMLElement;
    expect(within(row).getByText('0.50')).toBeTruthy();
    expect(within(row).getByText('Failing')).toBeTruthy();
  });
});

describe('/transparency/helpers', () => {
  it('gives each helper a card of plain words, then what no helper is given', async () => {
    const { default: HelpersPage } = await import('@/app/transparency/helpers/page');
    const { container } = render(<HelpersPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('What each helper can use');
    expect(container.textContent).toContain('Each gets only what its job needs');
    expect(screen.getByRole('link', { name: /Back/ }).getAttribute('href')).toBe('/transparency');
    const titles = Array.from(container.querySelectorAll('section > h2')).map((h) => h.textContent);
    expect(titles).toEqual([...AI_AGENT_NAMES.map(helperName), 'Never given to any helper']);
    expect(rowsOf(screen.getByRole('region', { name: 'Ask' })).map((row) => row[0])).toContain('Read your book');
    expect(rowsOf(screen.getByRole('region', { name: 'Never given to any helper' })).map((row) => row[0])).toEqual(FORBIDDEN_TOOLS.map(neverGivenWords));
    expect(container.textContent).toContain('Placing a trade');
    // No code names: every helper and tool has words.
    expect(container.textContent).not.toMatch(/[a-z]+_[a-z]+/);
  });

  it('has plain words for every helper, tool and withheld tool in the policy', () => {
    for (const agent of AI_AGENT_NAMES) expect(helperName(agent)).not.toBe(agent);
    for (const tool of ALL_AI_TOOLS) expect(toolWords(tool)).not.toBe(tool);
    for (const tool of FORBIDDEN_TOOLS) expect(neverGivenWords(tool)).not.toBe(tool);
  });
});
