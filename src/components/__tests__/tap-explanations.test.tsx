// @vitest-environment jsdom
/** Row 545: a rule that was a hover title is now a tap a phone can use. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { RuleTile, TapTip } from '@/components/TapTip';
import { SuggestionNote } from '@/components/SuggestionNote';
import { APPROACHING_RULE } from '@/lib/watchlist-rule';
import type { UniverseTicker } from '@/lib/universe';

afterEach(cleanup);

describe('closing a tap explanation', () => {
  it('Escape closes the tile note from the button and from the note, and focus returns to the button', () => {
    render(<RuleTile label="Approaching" value="2" tone="text-accent" rule={APPROACHING_RULE} />);
    const button = screen.getByRole('button');
    fireEvent.click(button);
    fireEvent.keyDown(screen.getByRole('note'), { key: 'Escape' });
    expect(screen.queryByRole('note')).toBeNull();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    fireEvent.keyDown(button, { key: 'Escape' });
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('a press outside closes the tile note, a press inside does not', () => {
    render(
      <div>
        <RuleTile label="Approaching" value="2" tone="text-accent" rule={APPROACHING_RULE} />
        <p>elsewhere</p>
      </div>,
    );
    fireEvent.click(screen.getByRole('button'));
    fireEvent.pointerDown(screen.getByRole('note'));
    expect(screen.getByRole('note')).toBeTruthy();
    fireEvent.pointerDown(screen.getByText('elsewhere'));
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('TapTip closes on Escape and on an outside press too, and an overlay note is laid over the page, not in the flow', () => {
    render(
      <div>
        <TapTip label="Setup" overlay>
          Setup rule
        </TapTip>
        <p>elsewhere</p>
      </div>,
    );
    const button = screen.getByRole('button', { name: 'Setup' });
    fireEvent.click(button);
    expect(screen.getByRole('note').className).toContain('absolute');
    fireEvent.keyDown(button, { key: 'Escape' });
    expect(screen.queryByRole('note')).toBeNull();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    fireEvent.pointerDown(screen.getByText('elsewhere'));
    expect(screen.queryByRole('note')).toBeNull();
  });
});

describe('tap explanations', () => {
  it('the Approaching tile shows its rule on a tap, closes on a second tap, and the label is whole (not cut)', () => {
    const { container } = render(<RuleTile label="Approaching" value="2" tone="text-accent" rule={APPROACHING_RULE} />);
    expect(screen.queryByRole('note')).toBeNull();
    const button = screen.getByRole('button');
    expect(button.className).toContain('min-h-11');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    // Never truncated: no `truncate` class on the label.
    expect(container.textContent).toContain('Approaching');
    expect(screen.getByText('Approaching').className).not.toContain('truncate');
    fireEvent.click(button);
    expect(screen.getByRole('note').textContent).toBe(APPROACHING_RULE);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(button);
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('a tile with no rule is plain, with no button', () => {
    render(<RuleTile label="Watching" value="4" tone="text-ink" />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('TapTip is a 44px control that reveals 12px words', () => {
    render(<TapTip label="Setup">Setup score 0-100.</TapTip>);
    const button = screen.getByRole('button', { name: 'Setup' });
    expect(button.className).toContain('min-h-11');
    expect(button.className).toContain('min-w-11');
    fireEvent.click(button);
    const note = screen.getByRole('note');
    expect(note.textContent).toBe('Setup score 0-100.');
    expect(note.className).toContain('text-xs');
  });

  it('the priced-not-scored note is visible text, never a hover title', () => {
    const { container } = render(<SuggestionNote stock={{ symbol: 'CBA', scored: false } as unknown as UniverseTicker} />);
    expect(container.textContent).toBe('priced, not scored yet');
    expect(container.querySelector('[title]')).toBeNull();
  });
});
