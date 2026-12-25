// @vitest-environment jsdom
/** The team page's sample of the dots card works as Radar's does, so nothing on it is a button that does nothing. */
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { VisualShowcase } from '@/components/visual/VisualShowcase';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  usePathname: () => '/visual-library',
  useSearchParams: () => new URLSearchParams(),
}));

const SIZE = { width: 277, height: 260 };
beforeEach(() => {
  installMemoryStorage();
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 0, bottom: 0, x: 0, y: 0, ...SIZE, toJSON: () => ({}) });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const draw = () => act(async () => { render(<VisualShowcase />); });
const sample = () => within(document.querySelector<HTMLElement>('[data-dots-states]')!);
const chosen = () => document.querySelector('[data-dots-states] [data-picked]')!.getAttribute('data-picked');

it('chooses another name for a press in the middle of the chart', async () => {
  await draw();
  expect(chosen()).toBe('EXA');
  fireEvent.click(sample().getByRole('button', { name: /names as dots/ }), { clientX: SIZE.width / 2, clientY: SIZE.height / 2 });
  expect(chosen()).toBe('EXC');
});

it('opens the list at the names not drawn, and goes back to the dots', async () => {
  await draw();
  fireEvent.click(sample().getByRole('button', { name: /4 names not drawn/ }));
  expect(document.querySelector('[data-dots-states] details[open] > summary')?.textContent).toContain('4 with a figure missing');
  fireEvent.click(sample().getAllByRole('radio', { name: 'Dots' })[0]!);
  expect(sample().getByRole('button', { name: /names as dots/ })).toBeTruthy();
});

it('turns the card that did not load to its list too', async () => {
  await draw();
  fireEvent.click(sample().getAllByRole('radio', { name: 'List' })[1]!);
  expect(sample().getByText('The three-month moves and profits did not load.')).toBeTruthy();
});
