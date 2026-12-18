// @vitest-environment jsdom
/**
 * WeekDots, the "This week" row on Learn's progress page (learn-progress.html): seven day letters, a
 * finished lesson shown by a filled dot as well as colour, today outlined, read as words, nothing to tap.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { WeekDots, weekDotsLabel, type WeekDay } from '@/components/ScreenKitCards';

afterEach(cleanup);

const NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const week = (learned: string[], today?: string): WeekDay[] =>
  NAMES.map((day) => ({ day, learned: learned.includes(day), today: day === today }));
const days = (container: HTMLElement) => [...(container.firstElementChild?.children ?? [])] as HTMLElement[];

it('draws seven day letters, Monday first', () => {
  const { container } = render(<WeekDots days={week([])} />);
  expect(days(container).map((d) => d.textContent)).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
});

it('says the week in words for a screen reader, with today', () => {
  render(<WeekDots days={week(['Monday', 'Wednesday'], 'Thursday')} />);
  expect(screen.getByRole('img', { name: '2 days this week: Monday, Wednesday. Today is Thursday.' })).toBeTruthy();
  expect(weekDotsLabel(week(['Friday']))).toBe('1 day this week: Friday.');
  // An empty week is plain, never a warning or a broken streak.
  expect(weekDotsLabel(week([], 'Monday'))).toBe('No lessons finished this week yet. Today is Monday.');
});

it('marks a learned day by a filled dot as well as its colour, and outlines today', () => {
  const { container } = render(<WeekDots days={week(['Wednesday'], 'Friday')} />);
  const [, tue, wed, , fri] = days(container);
  expect(wed.dataset.learned).toBe('true');
  expect(wed.className).toContain('bg-positive-tint');
  expect(wed.lastElementChild!.className).toContain('bg-current');
  expect(tue.dataset.learned).toBe('false');
  expect(tue.lastElementChild!.className).toContain('border-current');
  expect(tue.lastElementChild!.className).not.toContain('bg-current');
  expect(fri.dataset.today).toBe('true');
  expect(fri.className).toContain('ring-2');
  expect(days(container).filter((d) => d.dataset.today === 'true')).toHaveLength(1);
});

it('is not a tap target, has no streak words, and keeps the 12px floor', () => {
  const { container } = render(<WeekDots days={week(['Monday', 'Tuesday', 'Wednesday'], 'Wednesday')} />);
  expect(container.querySelector('a, button, [tabindex]')).toBeNull();
  expect(container.textContent).not.toMatch(/streak|miss|lost|keep going/i);
  for (const d of days(container)) {
    expect(d.className).toContain('text-xs');
    expect(d.className).not.toMatch(/text-\[(?:[0-9]|1[01])px\]/);
    expect(d.getAttribute('aria-hidden')).toBe('true');
  }
});
