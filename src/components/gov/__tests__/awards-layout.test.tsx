// @vitest-environment jsdom
/** Gov Awards as explore-awards.html draws it: who the award names, its own title when opened, and the failed read. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GovAwardsView } from '@/components/gov/GovAwardsView';
import type { GovAward } from '@/lib/gov-awards';

afterEach(cleanup);

const award = (id: string, extra: Partial<GovAward> = {}): GovAward => ({
  id, region: 'US', kind: 'contract', agency: 'Department of Defense', recipient: 'AMERICAN SUPERCONDUCTOR CORP', tickers: ['AMSC'],
  theme: 'grid', amount: '$5M', amountUsd: 5_000_000, date: '2025-09-24', why: '',
  summary: 'SUPERCONDUCTOR MOTOR. PHASES I, II AND III.',
  source: { name: 'USAspending', domain: 'usaspending.gov', url: 'https://www.usaspending.gov/award/1' },
  ...extra,
});

describe('Gov Awards', () => {
  it('names the ticker, the company and its industry under each award, and the theme where no industry is known', () => {
    render(
      <GovAwardsView
        awards={[award('usa-1'), award('usa-2', { tickers: ['FEIM'], amountUsd: 314_000, amount: '$314K' })]}
        companies={{ AMSC: 'American Superconductor', FEIM: 'Frequency Electronics' }}
        industries={{ AMSC: 'Power' }}
        themes={{ grid: 'Power grid' }}
        readStatus="complete"
      />,
    );
    const rows = within(screen.getByRole('region', { name: 'US government awards' })).getAllByRole('listitem');
    expect(rows[0].textContent).toContain('AMSC · American Superconductor · Power');
    expect(rows[1].textContent).toContain('FEIM · Frequency Electronics · Power grid');
  });

  it('opens an award under its own first sentence, with who it names under that', () => {
    render(<GovAwardsView awards={[award('usa-1')]} companies={{ AMSC: 'American Superconductor' }} industries={{ AMSC: 'Power' }} readStatus="complete" />);
    fireEvent.click(screen.getByRole('button', { name: /US\$5M/ }));
    const drawer = screen.getByRole('dialog', { name: 'Superconductor motor' });
    expect(within(drawer).getByText('AMSC · American Superconductor · Power')).toBeTruthy();
    // The agency's capitals read in sentence case under Described as, as the render asks until plain titles exist.
    expect(within(drawer).getByText('Superconductor motor. Phases I, II and III.')).toBeTruthy();
    expect(within(drawer).getByText('Open on USAspending', { exact: false })).toBeTruthy();
  });

  it('says plainly that the read failed, shows nothing stale, and offers Try again across the width', () => {
    render(<GovAwardsView awards={[award('usa-1')]} readStatus="failed" fetchedAt="2026-12-10T00:00:00Z" />);
    const alert = screen.getByRole('alert');
    expect(within(alert).getByText('Awards could not be checked')).toBeTruthy();
    expect(screen.queryByText(/Superconductor motor/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' }).className).toContain('w-full');
  });
});
