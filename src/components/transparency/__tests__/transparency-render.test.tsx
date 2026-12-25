// @vitest-environment jsdom
/**
 * /transparency/rules as transparency.html draws it (20 Dec): the card's front page with two checks and "All six
 * measures", the render's three plain lines for what the AI may and never does, one card of four rows,
 * and the source line; then "All six measures" and "What each helper can use" as a page each. Every
 * plain word is tied to the code: a rule's line shows only while the rule is in the policy, and every
 * helper and tool has plain words, or this fails.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { AI_AGENT_NAMES, AI_AGENTS_NOT_WIRED, AI_MAY, AI_NEVER, ALL_AI_TOOLS, FORBIDDEN_TOOLS, WIRED_AI_AGENT_NAMES } from '@/lib/ai/policy';
import { buildAiSystemCard } from '@/lib/ai/system-card';
import { helperName, mayLines, measuresOf, neverGivenWords, neverLines, toolWords, two } from '@/components/transparency/cardWords';
import { writtenDay } from '@/lib/local-day';
import { RECOVERY_MODEL_META } from '@/lib/ml/recovery-probability';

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

describe('/transparency/rules, the front of the card', () => {
  it('opens on two checks, the three plain lines on each side, and one card of four rows', async () => {
    const { default: RulesPage } = await import('@/app/transparency/rules/page');
    const { container } = render(<RulesPage />);
    const checks = screen.getByRole('region', { name: 'Checks, run as this page opened' });
    expect(rowsOf(checks)).toEqual([['Safety', 'Passing'], ['Quality', 'Passing'], ['All six measures']]);
    expect(within(checks).getByRole('link', { name: 'All six measures' }).getAttribute('href')).toBe('/transparency/measures');

    const may = screen.getByRole('region', { name: 'The AI may' });
    expect(rowsOf(may).map((row) => row[0])).toEqual(['Explain a score in plain words', 'Answer from the stored facts you can see', 'Say when it does not know']);
    expect(may.querySelector('li > span')?.className).toContain('bg-positive-tint');
    const never = screen.getByRole('region', { name: 'The AI never' });
    expect(rowsOf(never).map((row) => row[0])).toEqual(['Invents a number', 'Gives advice or tells you to trade', 'Changes a score']);
    // A cross sits on amber, never red: red means a price fell.
    expect(never.querySelector('li > span')?.className).toContain('bg-accent-tint');

    const more = screen.getByRole('region', { name: 'More about the card' });
    const helpers = within(more).getByRole('link', { name: /What each helper can use/ });
    expect(helpers.getAttribute('href')).toBe('/transparency/helpers');
    // Only helpers that do work today are counted: the alert writer is declared, and called by nothing.
    expect(helpers.textContent).toContain(`${AI_AGENT_NAMES.length - 1} helpers, each with a short list`);
    expect(within(more).getByText('Guardrails')).toBeTruthy();
    expect(within(more).getByText(/^\d+ rules$/)).toBeTruthy();
    expect(within(more).getByText('The full text')).toBeTruthy();
    expect(within(more).getByRole('link', { name: /For machines/ }).getAttribute('href')).toBe('/api/ai/system-card');

    // Every rule in full, one tap deeper.
    const full = container.querySelector('pre')?.textContent ?? '';
    for (const rule of [...AI_MAY, ...AI_NEVER]) expect(full).toContain(rule);

    expect(container.textContent).toContain('Built from the code, so it cannot drift');
    // How it works goes to Support from the front page, which anyone can read (ruling 21 Dec).
    expect(screen.getByRole('link', { name: 'How it works' }).getAttribute('href')).toBe('/support');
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

  it('ties the two never lines a guard enforces to that guard as well as their rule', () => {
    const card = buildAiSystemCard();
    const without = (guard: string) => ({ ...card, guardrails: { ...card.guardrails, guards: card.guardrails.guards.filter((id) => id !== guard) } });
    expect(card.guardrails.guards).toEqual(expect.arrayContaining(['grounding', 'regulated-advice']));
    expect(neverLines(without('grounding'))).toEqual(['Gives advice or tells you to trade', 'Changes a score']);
    expect(neverLines(without('regulated-advice'))).toEqual(['Invents a number', 'Changes a score']);
    // A guard with no line of its own takes none away.
    expect(neverLines(without('pii-exposure'))).toHaveLength(3);
  });
});

describe('the bar on the system card', () => {
  it.each([
    ['transparency/rules', '@/app/transparency/rules/page'],
    ['transparency/measures', '@/app/transparency/measures/page'],
    ['transparency/helpers', '@/app/transparency/helpers/page'],
  ])('/%s opens under the bar every page outside the app has: the mark and a plain name, a link Home', async (_name, path) => {
    const { default: Page } = (await import(/* @vite-ignore */ path)) as { default: () => ReactNode };
    render(<Page />);
    const bar = screen.getByRole('banner');
    const home = within(bar).getByRole('link', { name: 'Lyra home' });
    expect(home.getAttribute('href')).toBe('/');
    // One name, in the bar, in plain ink: the mark is the screen's only gradient.
    expect(screen.getAllByText('Lyra')).toHaveLength(1);
    expect(within(home).getByText('Lyra').className).toContain('text-ink');
    // The title and its back arrow come after the bar, not inside it.
    const title = screen.getByRole('heading', { level: 1 });
    expect(bar.contains(title)).toBe(false);
    expect(bar.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('/transparency/measures', () => {
  it('lists all six by plain name and meaning, figures to two places, tags where drawn', async () => {
    const { default: MeasuresPage } = await import('@/app/transparency/measures/page');
    render(<MeasuresPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('All six measures');
    expect(screen.getByRole('link', { name: /Back/ }).getAttribute('href')).toBe('/transparency/rules');
    const rows = rowsOf(screen.getByRole('region', { name: 'All six measures' }));
    expect(rows.map((row) => row[0])).toEqual(['Safety', 'Quality', 'Finds the right source', 'Puts the right source first', 'Stays inside the facts', 'Tells which fallen shares recover']);
    expect(rows[0]).toEqual(['Safety', 'Refuses advice and unsafe asks', 'Passing']);
    expect(rows[1]).toEqual(['Quality', 'Answers match the stored facts', 'Passing']);
    expect(rows[2]?.slice(0, 2)).toEqual(['Finds the right source', 'In its top three · 1 is perfect']);
    expect(rows[2]?.[2]).toMatch(/^\d\.\d{2}$/);
    expect(rows[2]).toHaveLength(3);
    expect(rows[4]).toEqual(['Stays inside the facts', 'Passing']);
    // Not run as the page opened: its figure was stored when the model was trained, so it says when.
    expect(rows[5]?.[1]).toBe(`Tested on made-up examples, ${writtenDay(RECOVERY_MODEL_META.trainedAt)} · 0.5 is a coin toss, 1 is perfect`);
    expect(rows[5]?.[1]).toMatch(/, \d{1,2} [A-Z][a-z]{2,3} 20\d\d ·/);
    // Once the model is trained on real prices this fails, and the words above must change with it.
    expect(RECOVERY_MODEL_META.provenance).toContain('reproducible reference dataset');
    expect(rows[3]?.[1]).toBe('Not second or third · 1 is first every time');
    expect(rows[5]?.[2]).toMatch(/^\d\.\d{2}$/);
    // To the map of the AI from an inner page.
    expect(screen.getByRole('link', { name: 'How it works' }).getAttribute('href')).toBe('/transparency');
  });

  it('rounds a failing figure down, so it never shows as the line it missed', () => {
    const evals = buildAiSystemCard().evaluations;
    const at = (recallAt3: number, mrr: number) => measuresOf({ ...evals, retrieval: { ...evals.retrieval, recallAt3, mrr } });
    const [, , finds, ranks] = at(0.896, 0.746);
    expect([finds.value, finds.ok]).toEqual(['0.89', false]);
    expect([ranks.value, ranks.ok]).toEqual(['0.74', false]);
    // A passing figure keeps ordinary rounding, and a held-in-binary figure keeps its own two places.
    const [, , passes] = at(0.904, 0.8);
    expect([passes.value, passes.ok]).toEqual(['0.90', true]);
    expect(two(0.29, true)).toBe('0.29');
    expect(two(0.899999, true)).toBe('0.89');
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
    expect(screen.getByRole('link', { name: /Back/ }).getAttribute('href')).toBe('/transparency/rules');
    expect(screen.getByRole('link', { name: 'How it works' }).getAttribute('href')).toBe('/transparency');
    const titles = Array.from(container.querySelectorAll('section > h2')).map((h) => h.textContent);
    expect(titles).toEqual([...WIRED_AI_AGENT_NAMES.map(helperName), 'Never given to any helper']);
    // A helper nothing calls is not shown as one Lyra has, nor is the tool only it holds.
    expect(titles).not.toContain('Alert writer');
    expect(container.textContent).not.toContain('Word an alert');
    expect(titles).toEqual(['Research analyst', 'Risk analyst', 'Bear case', 'News sorter', 'Filings reader', 'Ask', 'Paper Bot check', 'Never given to any helper']);
    expect(rowsOf(screen.getByRole('region', { name: 'Ask' })).map((row) => row[0])).toContain('Read your book');
    expect(rowsOf(screen.getByRole('region', { name: 'Never given to any helper' })).map((row) => row[0])).toEqual(FORBIDDEN_TOOLS.map(neverGivenWords));
    expect(container.textContent).toContain('Placing a trade');
    // No code names: every helper and tool has words.
    expect(container.textContent).not.toMatch(/[a-z]+_[a-z]+/);
  });

  it('lists every helper in the policy but the ones marked not wired', () => {
    expect(AI_AGENTS_NOT_WIRED).toEqual(['alert_composer']);
    expect([...WIRED_AI_AGENT_NAMES, ...AI_AGENTS_NOT_WIRED].sort()).toEqual([...AI_AGENT_NAMES].sort());
  });

  it('has plain words for every helper, tool and withheld tool in the policy', () => {
    for (const agent of AI_AGENT_NAMES) expect(helperName(agent)).not.toBe(agent);
    for (const tool of ALL_AI_TOOLS) expect(toolWords(tool)).not.toBe(tool);
    for (const tool of FORBIDDEN_TOOLS) expect(neverGivenWords(tool)).not.toBe(tool);
  });
});
