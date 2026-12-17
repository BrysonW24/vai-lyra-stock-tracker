// @vitest-environment jsdom
/**
 * The shared pieces that many Explore routes draw (DetailDrawer, HelpDrawer, SourceLink) keep the
 * kit's floor at every width: no text under 12px and a 44px close. Before, the drawer's line under
 * the title was 11px and its close 32px from 768px up, and the help drawer's terms were 10-11px.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DetailDrawer } from '@/components/DetailDrawer';
import { HelpDrawer } from '@/components/education/HelpDrawer';
import { SourceLink } from '@/components/SourceLink';

afterEach(cleanup);

// By attribute, not role: jsdom cannot compute styles inside the drawer (its safe-area padding).
const dialogEl = () => document.querySelector('[role="dialog"]') as HTMLElement;

const UNDER_FLOOR = /\btext-\[(9|10|11)px\]|\btext-2xs\b/;
const classesUnder = (root: ParentNode) => Array.from(root.querySelectorAll<HTMLElement>('[class]')).filter((el) => UNDER_FLOOR.test(el.className));

describe('DetailDrawer', () => {
  it('draws the line under its title at 12px and its close at 44px at every width', () => {
    render(
      <DetailDrawer open onClose={() => {}} title="A drawer" subtitle="Read 18 Dec">
        <p>Body</p>
      </DetailDrawer>,
    );
    const dialog = dialogEl();
    expect(classesUnder(dialog)).toEqual([]);
    expect(screen.getByText('Read 18 Dec').className).toMatch(/\btext-xs\b/);
    const close = dialog.querySelector('button[aria-label="Close"]') as HTMLElement;
    expect(close.className).toMatch(/(^|\s)h-11(\s|$)/);
    expect(close.className).toMatch(/(^|\s)w-11(\s|$)/);
    expect(close.className).not.toMatch(/\bh-8\b|\bw-8\b/);
  });
});

describe('HelpDrawer', () => {
  it('draws every term, definition and note at 12px or more, and Learn more as a 44px link', () => {
    render(
      <HelpDrawer
        title="How themes work"
        intro="A theme groups names that move on the same story."
        terms={[
          { term: 'Theme', what: 'Names that move on the same story.', moduleId: 'market-cap' },
          { term: 'Breadth', what: 'How many names in the theme are rising.' },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'How themes work' }));
    const dialog = dialogEl();
    expect(classesUnder(dialog)).toEqual([]);
    // The title is the only "what the terms mean" line; there is no second label above the terms.
    expect(screen.queryByText('What the terms mean')).toBeNull();
    expect(screen.getByText('Theme').className).toMatch(/\btext-xs\b/);
    expect(screen.getByText('Names that move on the same story.').className).toMatch(/\btext-(xs|sub)\b/);
    const learn = Array.from(dialog.querySelectorAll('a')).find((a) => a.textContent?.includes('Learn more')) as HTMLElement;
    expect(learn.className).toMatch(/\bmin-h-11\b/);
  });
});

describe('SourceLink', () => {
  it('draws its line at 12px or more, linked or not, and stays a 44px target', () => {
    render(
      <>
        <SourceLink name="SEC EDGAR" href="https://www.sec.gov/" readAt="2026-12-18T00:00:00Z" />
        <SourceLink name="A stored file" href={null} />
      </>,
    );
    const linked = document.querySelector('[data-source-link="link"]') as HTMLElement;
    const plain = document.querySelector('[data-source-link="none"]') as HTMLElement;
    for (const el of [linked, plain]) {
      expect(el.className).toMatch(/\btext-xs\b/);
      expect(el.className).toContain('min-h-[44px]');
      expect(classesUnder(el.parentElement as HTMLElement)).toEqual([]);
    }
  });
});
