// @vitest-environment jsdom
/**
 * The kit Sheet's two options. wide="side" (Customise Home): from 768px a 420px panel on the right
 * with the page in view beside it. wide="columns" (feedback): the centred sheet, up to 760px across. Every Sheet without it is pinned exactly as it was, and the side
 * panel keeps the same Escape, 44px close, focus moved in and focus returned.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sheet } from '@/components/ScreenKitForms';

afterEach(cleanup);

const parts = () => {
  const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
  return {
    outer: dialog.parentElement as HTMLElement,
    backdrop: dialog.parentElement?.firstElementChild as HTMLElement,
    dialog,
    handle: dialog.firstElementChild as HTMLElement,
    close: dialog.querySelector('button[aria-label="Close"]') as HTMLButtonElement,
  };
};

function Opener({ wide }: { wide?: 'side' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open</button>
      <Sheet open={open} title="A sheet" onClose={() => setOpen(false)} wide={wide}>
        <button type="button">Inside</button>
      </Sheet>
    </>
  );
}

describe('Sheet without wide', () => {
  it('is drawn exactly as before: bottom sheet on a phone, centred from 640px', () => {
    render(<Sheet open title="A sheet" onClose={() => {}}><p>Body</p></Sheet>);
    const { outer, backdrop, dialog, handle } = parts();
    expect(outer.className).toBe('fixed inset-0 z-50 flex items-end justify-center sm:items-center');
    expect(backdrop.className).toBe('absolute inset-0 bg-black/40');
    expect(dialog.className).toBe('relative max-h-[85dvh] w-full overflow-y-auto rounded-t-panel border border-line bg-panel p-4 text-left pb-[max(1rem,env(safe-area-inset-bottom))] sm:max-w-md sm:rounded-panel');
    expect(handle.className).toBe('mx-auto -mt-1 mb-2 block h-1 w-9 rounded-full bg-line-strong sm:hidden');
    expect(dialog.hasAttribute('data-sheet')).toBe(false);
  });
});

describe('Sheet wide="side"', () => {
  it('is the bottom sheet on a phone and a 420px right-hand panel from 768px, with the page left in view', () => {
    render(<Sheet open title="A sheet" onClose={() => {}} wide="side"><p>Body</p></Sheet>);
    const { outer, backdrop, dialog, handle, close } = parts();
    expect(dialog.getAttribute('data-sheet')).toBe('side');
    expect(outer.className).toContain('items-end');
    expect(outer.className).toContain('md:justify-end');
    expect(outer.className).not.toContain('sm:items-center');
    expect(dialog.className).toContain('md:w-[420px]');
    expect(dialog.className).toContain('rounded-t-panel');
    expect(handle.className).toContain('md:hidden');
    // The page beside the panel is not dimmed from 768px, so the reader sees it change.
    expect(backdrop.className).toContain('md:bg-transparent');
    expect(close.className).toMatch(/\bh-11\b/);
    expect(close.className).toMatch(/\bw-11\b/);
  });

  it('keeps Escape, focus moved in, and focus returned to the opener', () => {
    // jsdom lays nothing out, so the focus trap would find no visible control to move to.
    Object.defineProperty(HTMLElement.prototype, 'checkVisibility', { value: () => true, configurable: true });
    render(<Opener wide="side" />);
    const opener = screen.getByText('Open');
    opener.focus();
    fireEvent.click(opener);
    expect(document.querySelector('[role="dialog"]')?.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(opener);
    delete (HTMLElement.prototype as { checkVisibility?: unknown }).checkVisibility;
  });

  it('closes from its Close button and from the page beside it', () => {
    const onClose = vi.fn();
    render(<Sheet open title="A sheet" onClose={onClose} wide="side"><p>Body</p></Sheet>);
    fireEvent.click(parts().close);
    fireEvent.click(parts().backdrop);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('Sheet wide="columns"', () => {
  it('is the usual centred sheet, dimmed behind, that only grows wider from 768px', () => {
    render(<Sheet open title="A sheet" onClose={() => {}}><p>Body</p></Sheet>);
    const plain = parts();
    const drawn = { outer: plain.outer.className, backdrop: plain.backdrop.className, dialog: plain.dialog.className, handle: plain.handle.className };
    cleanup();
    render(<Sheet open title="A sheet" onClose={() => {}} wide="columns"><p>Body</p></Sheet>);
    const { outer, backdrop, dialog, handle } = parts();
    expect(dialog.getAttribute('data-sheet')).toBe('columns');
    expect({ outer: outer.className, backdrop: backdrop.className, handle: handle.className }).toEqual({ outer: drawn.outer, backdrop: drawn.backdrop, handle: drawn.handle });
    const added = dialog.className.split(' ').filter((name) => !drawn.dialog.split(' ').includes(name));
    expect(added).toHaveLength(1);
    expect(added[0]).toMatch(/^md:max-w-/);
  });
});
