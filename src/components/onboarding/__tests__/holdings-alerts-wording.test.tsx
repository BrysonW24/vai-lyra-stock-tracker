// @vitest-environment jsdom
/** The holdings step promises alerts only where alerts are sent. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PortfolioBuilderTable } from '@/components/onboarding/PortfolioBuilderTable';

const account = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => account.on }));

afterEach(cleanup);

const text = () => render(<PortfolioBuilderTable portfolio={[]} onChange={() => {}} onNext={() => {}} />).container.textContent;

describe('holdings step wording', () => {
  it('mentions no alerts on Solo', () => {
    account.on = false;
    const shown = text();
    expect(shown).toContain('required for portfolio value and profit or loss.');
    expect(shown).not.toMatch(/alert/i);
  });

  it('keeps performance alerts on an account', () => {
    account.on = true;
    expect(text()).toContain('required for portfolio value and performance alerts.');
  });
});
