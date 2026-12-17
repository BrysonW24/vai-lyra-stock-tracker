// @vitest-environment jsdom
/** The help drawer in the kit look: a sheet with the title once, Escape and the close return focus to the "?". */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HelpDrawer } from '@/components/education/HelpDrawer';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

afterEach(cleanup);

const terms = [
  { term: 'Theme', what: 'Names that move on the same story.', moduleId: 'market-cap' },
  { term: 'Breadth', what: 'How many names in the theme are rising.' },
];
const open = (props: Partial<Parameters<typeof HelpDrawer>[0]> = {}) => {
  render(<HelpDrawer title="What the terms mean" intro="Words you will see here." terms={terms} {...props} />);
  const trigger = screen.getByRole('button', { name: 'What the terms mean' });
  trigger.focus();
  fireEvent.click(trigger);
  return { trigger, dialog: screen.getByRole('dialog') };
};

describe('HelpDrawer sheet', () => {
  it('draws the title once, the intro, each term and its definition, and a Learn more only where a lesson exists', () => {
    const { dialog } = open();
    expect(within(dialog).getAllByText('What the terms mean')).toHaveLength(1);
    expect(within(dialog).getByText('Words you will see here.')).toBeTruthy();
    expect(within(dialog).getByText('Theme')).toBeTruthy();
    expect(within(dialog).getByText('How many names in the theme are rising.')).toBeTruthy();
    expect(within(dialog).getAllByRole('link', { name: /Learn more/ })).toHaveLength(1);
  });

  it('opens as the side sheet and keeps the page behind it', () => {
    const { dialog } = open();
    expect(dialog.getAttribute('data-sheet')).toBe('side');
  });

  it('says no claim about where figures come from, only that it is research', () => {
    const { dialog } = open();
    expect(dialog.textContent).not.toMatch(/deterministic|backend/i);
    expect(dialog.textContent).toContain('Research only.');
  });

  it('keeps a footnote a page gives it', () => {
    const { dialog } = open({ footnote: 'Stages describe the research view of adoption.' });
    expect(within(dialog).getByText('Stages describe the research view of adoption.')).toBeTruthy();
    expect(dialog.textContent).not.toContain('Research only.');
  });

  it('Escape closes it and focus goes back to the "?"', () => {
    const { trigger } = open();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('the 44px close closes it and focus goes back to the "?"', () => {
    const { trigger, dialog } = open();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
