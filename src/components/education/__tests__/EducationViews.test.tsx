// @vitest-environment jsdom
/** The Academy opens at the right place, and claims a live example only when the scan holds one. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EducationHub } from '@/components/education/EducationHub';
import { LearningPath } from '@/components/education/LearningPath';
import { demoDashboardData } from '@/lib/demo-data';
import { EDUCATION_MODULES, getModule } from '@/lib/education';
import { saveOnboardingSummary } from '@/lib/onboarding-summary';
import type { SignalRow } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

let query = '';
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(query), useRouter: () => ({ back: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

beforeEach(installMemoryStorage);
afterEach(() => {
  cleanup();
  query = '';
});

const signal = (symbol: string, rsi: number): SignalRow => ({ ...demoDashboardData.signals[0], symbol, rsi });
const title = () => screen.getByRole('heading', { level: 2 }).textContent;

describe('LearningPath', () => {
  it('opens at the level chosen in setup and unfolds a topic on tap', () => {
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, experienceLevel: 'advanced' });
    render(<LearningPath />);
    expect(screen.getByRole('button', { name: 'Advanced · you' })).toBeTruthy();
    expect(screen.getByText('Market regimes')).toBeTruthy();

    expect(screen.queryByText('How Lyra uses it')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Market regimes/ }));
    expect(screen.getByText('How Lyra uses it')).toBeTruthy();
  });
});

describe('EducationHub', () => {
  it('opens the module named in the link', () => {
    query = 'module=free-cash-flow';
    render(<EducationHub signals={[]} />);
    expect(title()).toBe(getModule('free-cash-flow')?.title);
  });

  it('says when a search matches nothing', () => {
    render(<EducationHub signals={[]} />);
    expect(screen.getByText(`${EDUCATION_MODULES.length} topics`)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('Search topics...'), { target: { value: 'zzzz' } });
    expect(screen.getByText(/No topics found matching/)).toBeTruthy();
  });

  it('points to a scanned name only when it fits the lesson', () => {
    query = 'module=rsi';
    const { unmount } = render(<EducationHub signals={[signal('HOT', 70)]} />);
    expect(screen.queryByText('Live example on the radar')).toBeNull();
    unmount();

    render(<EducationHub signals={[signal('HOT', 70), signal('LOW', 30)]} />);
    expect(screen.getByText('LOW')).toBeTruthy();
    expect(screen.queryByText('HOT')).toBeNull();
  });
});
