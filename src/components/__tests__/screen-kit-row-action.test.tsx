// @vitest-environment jsdom
/**
 * PlainRow as a row that runs something (explore-economy.html's "Ask Lyra about inflation", which
 * opens Ask): the same row, drawn as a button named by the row, never a link.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Sparkles } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlainRow } from '@/components/ScreenKit';

afterEach(cleanup);

describe('PlainRow onClick, a row that runs something', () => {
  it('is a button with the row name that runs on a tap, and no link', () => {
    const ask = vi.fn();
    render(<ul><PlainRow name="Ask Lyra about inflation" icon={Sparkles} group="discover" chevron onClick={ask} /></ul>);
    const row = screen.getByRole('button', { name: 'Ask Lyra about inflation' });
    expect(row.getAttribute('type')).toBe('button');
    expect(screen.queryByRole('link')).toBeNull();
    fireEvent.click(row);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('keeps the tiled row look: 52px, full width, the tile and the arrow', () => {
    render(<ul><PlainRow name="Ask Lyra about inflation" icon={Sparkles} chevron onClick={() => {}} /></ul>);
    const row = screen.getByRole('button', { name: 'Ask Lyra about inflation' });
    expect(row.className.split(/\s+/)).toEqual(expect.arrayContaining(['flex', 'min-h-[52px]', 'items-center', 'w-full', 'text-left']));
    // The tile and the arrow are drawn but not read, so the name is the row's name alone.
    expect(row.querySelectorAll('[aria-hidden]').length).toBeGreaterThanOrEqual(2);
    expect(row.closest('li')).not.toBeNull();
  });

  it('is the 44px list row without a tile', () => {
    render(<ul><PlainRow name="Example: ask about this" chevron onClick={() => {}} /></ul>);
    const row = screen.getByRole('button', { name: 'Example: ask about this' });
    expect(row.className.split(/\s+/)).toContain('min-h-11');
    expect(row.className).not.toContain('min-h-[52px]');
  });

  it('is the 52px tall row with a 16px name when tall, still a button', () => {
    const run = vi.fn();
    render(<ul><PlainRow name="Example: ask about this" tall chevron onClick={run} /></ul>);
    const row = screen.getByRole('button', { name: 'Example: ask about this' });
    expect(row.className.split(/\s+/)).toContain('min-h-[52px]');
    expect(screen.getByText('Example: ask about this').className).toContain('text-[16px]');
    fireEvent.click(row);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('leaves a row with an address a link, and a row with neither plain', () => {
    render(
      <ul>
        <PlainRow name="Example page" chevron href="/welcome" />
        <PlainRow name="Example fact" value="3" />
      </ul>,
    );
    expect(screen.getByRole('link', { name: 'Example page' }).getAttribute('href')).toBe('/welcome');
    expect(screen.queryByRole('button')).toBeNull();
  });
});
