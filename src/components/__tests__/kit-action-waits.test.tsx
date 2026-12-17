// @vitest-environment jsdom
/**
 * The kit's Action learns to wait. /subscribe and the trade form each drew their own copy of the
 * primary button so that it could wait with its reason; now Action does it: given the id of the line
 * that says why, it stays focusable (aria-disabled, not disabled), looks muted, is described by that
 * line, and a tap does nothing. Without it, every Action is drawn exactly as before.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import tailwindConfig from '../../../tailwind.config';
import { Action } from '@/components/ScreenKit';
import { SubscribeForm } from '@/components/subscribe/SubscribeForm';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
const MUTED = ['aria-disabled:cursor-not-allowed', 'aria-disabled:opacity-60', 'aria-disabled:hover:brightness-100'];

/** The classes each kind of Action carried before it could wait, word for word. */
const BUTTON = 'items-center justify-center gap-[6px] rounded-control px-[16px] py-[6px] text-center text-body leading-tight transition disabled:opacity-60';
const PRIMARY = 'bg-[image:var(--lyra-brand-gradient)] font-semibold text-[color:var(--lyra-on-brand)] hover:brightness-105';
const QUIET = 'border border-line-strong bg-panel font-medium text-ink hover:bg-well';

function waitsOn(button: HTMLElement, reason: string) {
  expect((button as HTMLButtonElement).disabled).toBe(false);
  expect(button.getAttribute('aria-disabled')).toBe('true');
  const why = document.getElementById(button.getAttribute('aria-describedby') ?? '');
  expect(why?.textContent).toBe(reason);
  expect(classesOf(button)).toEqual(expect.arrayContaining(MUTED));
  button.focus();
  expect(document.activeElement).toBe(button);
}

describe('Action that waits', () => {
  it('stays focusable, reads as waiting, points to its reason, and a tap calls nothing', () => {
    const onClick = vi.fn();
    render(
      <>
        <Action wide onClick={onClick} waits="why">Save</Action>
        <p id="why">Pick a name first.</p>
      </>,
    );
    const button = screen.getByRole('button', { name: 'Save' });
    waitsOn(button, 'Pick a name first.');
    expect(screen.getByRole('button', { description: 'Pick a name first.' })).toBe(button);
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('as a submit button, does not send its form while it waits', () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Action block type="submit" waits="why">Send</Action>
        <p id="why">Not switched on here.</p>
      </form>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('once ready, is an ordinary button again: no wait marks, and the tap goes through', () => {
    const onClick = vi.fn();
    const { rerender } = render(<Action onClick={onClick} waits="why">Save</Action>);
    rerender(<Action onClick={onClick}>Save</Action>);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button.getAttribute('aria-disabled')).toBeNull();
    expect(button.getAttribute('aria-describedby')).toBeNull();
    expect(classesOf(button)).not.toEqual(expect.arrayContaining([MUTED[0]]));
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('changes nothing for an Action that does not wait', () => {
    const cases: Array<[ReactElement, string]> = [
      [<Action key="a">A</Action>, `${BUTTON} inline-flex min-h-11 ${PRIMARY} `],
      [<Action key="b" wide>B</Action>, `${BUTTON} inline-flex w-full min-h-11 ${PRIMARY} `],
      [<Action key="c" block>C</Action>, `${BUTTON} flex w-full min-h-[52px] ${PRIMARY} `],
      [<Action key="d" quiet>D</Action>, `${BUTTON} inline-flex min-h-11 ${QUIET} `],
      [<Action key="e" href="/x">E</Action>, `${BUTTON} inline-flex min-h-11 ${PRIMARY} `],
    ];
    for (const [element, classes] of cases) {
      const { container } = render(element);
      const el = container.firstElementChild!;
      expect(el.getAttribute('class')).toBe(classes);
      expect(el.hasAttribute('aria-disabled')).toBe(false);
      expect(el.hasAttribute('aria-describedby')).toBe(false);
      cleanup();
    }
  });

  it('is at least 44px tall on a phone: min-h-11 is pinned to 44px, the block is 52px', () => {
    expect(tailwindConfig.theme?.extend?.minHeight).toMatchObject({ 11: '44px' });
    render(
      <>
        <Action wide waits="why">Wide</Action>
        <Action block waits="why">Block</Action>
        <p id="why">Why.</p>
      </>,
    );
    expect(classesOf(screen.getByRole('button', { name: 'Wide' }))).toContain('min-h-11');
    expect(classesOf(screen.getByRole('button', { name: 'Block' }))).toContain('min-h-[52px]');
  });
});

describe('/subscribe uses the waiting Action', () => {
  it('when no channel is on, Get the briefing waits on its reason, stays on the opening and sends nothing', () => {
    const fetchStub = vi.fn();
    vi.stubGlobal('fetch', fetchStub);
    render(<SubscribeForm telegram={false} email={false} live />);
    const button = screen.getByRole('button', { name: 'Get the briefing' });
    waitsOn(button, 'Subscriptions are not switched on in this environment yet.');
    expect(classesOf(button)).toContain('min-h-[52px]');
    fireEvent.click(button);
    expect(screen.getByRole('heading', { name: 'The evening AI briefing' })).toBeTruthy();
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('when a channel is on, Get the briefing is ready and moves on', () => {
    render(<SubscribeForm telegram email live />);
    const button = screen.getByRole('button', { name: 'Get the briefing' });
    expect(button.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(button);
    expect(screen.queryByRole('heading', { name: 'The evening AI briefing' })).toBeNull();
  });
});
