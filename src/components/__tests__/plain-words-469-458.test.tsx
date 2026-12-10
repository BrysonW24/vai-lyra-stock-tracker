// @vitest-environment jsdom
/** Rows 458 and 469: plain words for levels; the strategy step does not flatter a beginner. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { StrategyPicker } from '@/components/onboarding/StrategyPicker';

afterEach(cleanup);
const base = { strategyId: 'momentum-recovery', overrides: {} };

describe('row 469', () => {
  it('shows no match before the first answer', () => {
    render(<StrategyPicker value={base} onChange={() => {}} />);
    expect(screen.queryByText('Your match so far')).toBeNull();
  });
  it('shows it once two answers are given ', () => {
    render(<StrategyPicker value={{ ...base, overrides: { risk: 'balanced', approach: 'steady' } }} onChange={() => {}} />);
    expect(screen.getByText('Your match so far')).toBeTruthy();
  });
  it('offers day trading to others but not to a beginner', () => {
    render(<StrategyPicker value={base} onChange={() => {}} />);
    expect(screen.getByText('Active day trading')).toBeTruthy();
    cleanup();
    render(<StrategyPicker value={base} onChange={() => {}} beginner />);
    expect(screen.queryByText('Active day trading')).toBeNull();
  });
  it('shows a beginner no win rate wording even in Advanced', () => {
    const { container } = render(<StrategyPicker value={base} onChange={() => {}} beginner />);
    (screen.getByText(/Advanced - pick a specific strategy/) as HTMLElement).click();
    expect(container.textContent?.toLowerCase()).not.toContain('win rate');
  });
});

describe('row 458', () => {
  it('uses the reader\'s own words for a level', () => {
    const t = readFileSync('src/lib/next-best-actions.ts', 'utf8') + readFileSync('src/lib/education.ts', 'utf8');
    expect(t).not.toMatch(/target buy zone|catch the trigger/);
    expect(t).toContain('reaches your level');
    expect(readFileSync('src/components/NextBestActions.tsx', 'utf8')).toContain('What to watch');
  });
});

import { OperatorProfileForm } from '@/components/onboarding/OperatorProfileForm';
describe('row 300', () => {
  it('explains why an older setup asks again, and only then', () => {
    render(<OperatorProfileForm profile={{ tradedBefore: 'yes', experienceLevel: 'beginner' } as never} onChange={() => {}} onNext={() => {}} />);
    expect(screen.getByText(/Your earlier setup kept only some answers/)).toBeTruthy();
    cleanup();
    render(<OperatorProfileForm profile={{ tradedBefore: 'yes' } as never} onChange={() => {}} onNext={() => {}} />);
    expect(screen.queryByText(/Your earlier setup kept only some answers/)).toBeNull();
  });
});
