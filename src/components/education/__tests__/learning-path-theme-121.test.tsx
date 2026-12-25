// @vitest-environment jsdom
/** Audit V4-121 (row 455): the learning path uses the theme's colours, not fixed dark ones, so an opened item stays readable in the light theme. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LearningPath } from '@/components/education/LearningPath';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));

beforeEach(installMemoryStorage);
afterEach(cleanup);

describe('learning path colours', () => {
  it('paint nothing with a fixed hex colour, closed or open', () => {
    const { container } = render(<LearningPath />);
    fireEvent.click(screen.getByRole('button', { name: 'Intermediate' }));
    fireEvent.click(screen.getByRole('button', { name: /Moving averages/ }));
    const fixed = [...container.querySelectorAll('[class]')].filter((el) => /\[#[0-9a-fA-F]{3,8}\]/.test(el.getAttribute('class') ?? ''));
    expect(fixed).toHaveLength(0);
    expect(screen.getByText('How Lyra uses it')).toBeTruthy();
  });
});
