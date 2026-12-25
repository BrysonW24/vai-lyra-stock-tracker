// @vitest-environment jsdom
/** `KeptRoom`: one room for every state of a card. That it is one height is the browser's to say: tests/e2e/kept-room.e2e.ts. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { KeptRoom } from '@/components/ScreenKitCards';

afterEach(cleanup);

const room = () => document.querySelector<HTMLElement>('[data-kept-room]')!;
const shape = <a href="/fullest">The fullest answer</a>;

describe('KeptRoom', () => {
  it('says in words what it is reading, over a grey block, and holds back the answer', () => {
    render(<KeptRoom shape={shape} reading="Reading the month's prices"><p>The answer</p></KeptRoom>);
    expect(screen.getByText("Reading the month's prices").closest('[aria-hidden="true"]')).toBeNull();
    expect(room().getAttribute('aria-busy')).toBe('true');
    expect(room().querySelectorAll('[data-skeleton]').length).toBe(1);
    expect(screen.queryByText('The answer')).toBeNull();
  });

  it('then shows the answer alone, over the same shape', () => {
    const { rerender } = render(<KeptRoom shape={shape} reading="Reading"><p>The answer</p></KeptRoom>);
    const kept = room().querySelector('[data-room-shape]');
    rerender(<KeptRoom shape={shape} reading={null}><p>The answer</p></KeptRoom>);
    expect(screen.getByText('The answer')).toBeTruthy();
    expect(screen.queryByText('Reading')).toBeNull();
    expect(room().getAttribute('aria-busy')).toBeNull();
    expect(room().querySelector('[data-skeleton]')).toBeNull();
    expect(room().querySelector('[data-room-shape]')).toBe(kept);
  });

  it('lays the answer out as the shape is, in a plain block, so one answer has one height', () => {
    render(<KeptRoom shape={shape}><p>The answer</p></KeptRoom>);
    expect(room().querySelector('[data-room-state]')?.className).not.toContain('flex');
  });

  it('never lets the shape be heard or pressed', () => {
    render(<KeptRoom shape={shape}><p>The answer</p></KeptRoom>);
    expect(screen.queryByRole('link')).toBeNull();
    // `invisible` is visibility: hidden, which also takes a link out of the Tab order.
    expect(room().querySelector('[data-room-shape]')?.className.split(' ')).toContain('invisible');
  });
});
