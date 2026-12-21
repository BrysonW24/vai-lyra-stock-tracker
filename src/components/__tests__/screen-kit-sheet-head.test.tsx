// @vitest-environment jsdom
/**
 * The head of one item opened over its list (explore-calendar.html, explore-smart-money.html: "An event
 * opened"): Back, the name at the page title's size, what it is under it. DetailDrawer draws it with `back`.
 */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DetailDrawer } from '@/components/DetailDrawer';
import { SheetHead } from '@/components/ScreenKitForms';

afterEach(cleanup);

const classes = (el: Element | null) => (el?.className ?? '').split(/\s+/);
// By attribute, not role: jsdom cannot compute styles inside the drawer (its safe-area padding).
const dialog = () => document.querySelector('[role="dialog"]') as HTMLElement;

describe('SheetHead', () => {
  it('draws Back as a 44px button, the name at the title size as an h2, and the line under it at 14px', () => {
    const onBack = vi.fn();
    const { container } = render(<SheetHead title="Adobe earnings" sub="ADBE · Adobe · Software" onBack={onBack} />);
    const back = container.querySelector('button[aria-label="Back"]') as HTMLButtonElement;
    expect(classes(back)).toEqual(expect.arrayContaining(['h-11', 'w-11', '-ml-[12px]']));
    const name = container.querySelector('h2');
    expect(name?.textContent).toBe('Adobe earnings');
    expect(classes(name)).toEqual(expect.arrayContaining(['text-title', 'font-bold', 'break-words']));
    expect(classes(container.querySelector('p'))).toEqual(expect.arrayContaining(['text-sub', 'text-ink-3']));
    expect(container.querySelector('h1')).toBeNull();
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('draws no empty line without what it is', () => {
    const { container } = render(<SheetHead title="Launch contract" onBack={() => undefined} />);
    expect(container.querySelector('p')).toBeNull();
  });
});

describe('DetailDrawer back', () => {
  it('heads an opened item with Back and no Close, puts the focus on Back, and Back closes it', () => {
    const onClose = vi.fn();
    render(
      <DetailDrawer back open onClose={onClose} title="Launch contract" subtitle="RKLB · Rocket Lab · Space launch">
        <p>Body</p>
      </DetailDrawer>,
    );
    const back = dialog().querySelector('button[aria-label="Back"]') as HTMLButtonElement;
    expect(dialog().querySelector('button[aria-label="Close"]')).toBeNull();
    expect(dialog().querySelector('h2')?.textContent).toBe('Launch contract');
    expect(dialog().textContent).toContain('RKLB · Rocket Lab · Space launch');
    expect(document.activeElement).toBe(back);
    expect(classes(dialog())).toContain('bg-ground');
    fireEvent.click(back);
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('is unchanged without it: a small title, its badge and Close, and no heading', () => {
    render(
      <DetailDrawer open onClose={() => undefined} title="A drawer" subtitle="Read 18 Dec" badge={<span>Prime</span>}>
        <p>Body</p>
      </DetailDrawer>,
    );
    expect(dialog().querySelector('button[aria-label="Back"]')).toBeNull();
    expect(document.activeElement).toBe(dialog().querySelector('button[aria-label="Close"]'));
    expect(dialog().textContent).toContain('Prime');
    expect(dialog().querySelector('h2')).toBeNull();
    expect(classes(dialog())).toContain('bg-chrome');
  });
});
