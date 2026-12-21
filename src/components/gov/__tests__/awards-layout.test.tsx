// @vitest-environment jsdom
/** Gov Awards as explore-awards.html draws it: who the award names, its own title when opened, and the failed read. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GovAwardsView } from '@/components/gov/GovAwardsView';
import { firstSentence, nameCase, sentenceCase } from '@/components/simple/award-text';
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
    // Described as is the record's own words, in sentence case; the source link holds the record as filed.
    expect(within(drawer).getByText('Superconductor motor. Phases I, II and III.')).toBeTruthy();
    expect(within(drawer).getByText('Open on USAspending', { exact: false })).toBeTruthy();
  });

  it('draws the count, short chip names and a source line under the opened award', () => {
    const { container } = render(<GovAwardsView awards={[award('usa-1')]} themes={{ grid: 'Defence & Drones' }} readStatus="complete" fetchedAt="2026-12-10T00:00:00Z" />);
    expect(container.textContent).toContain('United States');
    expect(container.textContent).not.toContain('Live:');
    expect(screen.getByRole('button', { name: 'Defence' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /US\$5M/ }));
    const drawer = screen.getByRole('dialog');
    // Found by address: jsdom throws resolving styles for a role lookup inside this drawer.
    expect(drawer.querySelector('a[href="/account/how-it-works"]')?.textContent).toBe('How it works');
    const source = drawer.querySelector('a[data-source-link="link"]');
    expect(source?.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-10T00:00:00Z');
    expect(drawer.querySelector('p time')?.getAttribute('datetime')).toBe('2026-12-10T00:00:00Z');
    expect(drawer.textContent).toContain('USAspending, read');
    expect(drawer.textContent).not.toContain('Record read');
  });

  it('says plainly that the read failed, shows nothing stale, and offers Try again across the width', () => {
    render(<GovAwardsView awards={[award('usa-1')]} readStatus="failed" fetchedAt="2026-12-10T00:00:00Z" />);
    const alert = screen.getByRole('alert');
    expect(within(alert).getByText('Awards could not be checked')).toBeTruthy();
    expect(screen.queryByText(/Superconductor motor/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' }).className).toContain('w-full');
  });
});

describe('award titles keep names and initials', () => {
  // Lyra-check-b's faults on #1079: names and short forms lowered, and titles cut after "U.S.".
  it.each([
    ['U.S. ARMY CONTRACTING COMMAND AWARD FOR COUNTER-UAS SYSTEMS.', [], 'U.S. Army contracting command award for counter-UAS systems.'],
    ['LOCKHEED MARTIN TEAMING WORK FOR DARPA.', ['LOCKHEED MARTIN CORP'], 'Lockheed Martin teaming work for DARPA.'],
    ['IGF::OT::IGF SUPPORT SERVICES.', [], 'IGF::OT::IGF support services.'],
    ['RADAR TEST RANGE FOR THE USAF AND AFRL.', [], 'Radar test range for the USAF and AFRL.'],
    ['DOD CLOUD WORK ON AWS WITH IBM.', [], 'DoD cloud work on AWS with IBM.'],
    ['GPU CLUSTER FOR THE FAA AND DHS.', [], 'GPU cluster for the FAA and DHS.'],
    ['ENGINES FROM GE FOR THE USN AND USSF.', [], 'Engines from GE for the USN and USSF.'],
  ])('reads %s', (summary, names, read) => {
    expect(sentenceCase(summary, names)).toBe(read);
  });

  // Lyra-check-b's two leftovers on #1079 (17 Dec): a one-letter initial, and large contractors that are not the recipient.
  it('keeps a one-letter initial in capitals and does not end the title there', () => {
    const read = sentenceCase('SMALL BUSINESS INNOVATION RESEARCH (SBIR) PHASE I: J. SMITH LAB STUDY. NEXT.');
    expect(read).toContain('phase I: J. ');
    expect(firstSentence(read)).toBe(read.slice(0, read.indexOf(' study.') + ' study'.length));
  });

  it.each([
    ['U.S. ARMY CONTRACT FOR BOEING 747 PARTS', 'U.S. Army contract for Boeing 747 parts'],
    ['COUNTER-UAS SENSOR DEVELOPMENT BY RAYTHEON. PHASE II.', 'Counter-UAS sensor development by Raytheon. Phase II.'],
    ['NORTHROP GRUMMAN AND GENERAL DYNAMICS TEAMING WITH L3HARRIS.', 'Northrop Grumman and General Dynamics teaming with L3Harris.'],
    ['GENERAL SUPPORT SERVICES.', 'General support services.'],
  ])('keeps a large contractor\'s spelling when it is not the recipient: %s', (summary, read) => {
    expect(sentenceCase(summary)).toBe(read);
  });

  it('never cuts a title after an initialism, and uses the whole summary when the first sentence is short', () => {
    expect(firstSentence('U.S. Army contracting command. Second part.')).toBe('U.S. Army contracting command');
    expect(firstSentence('SBIR. Thin-film chips for NASA.')).toBe('SBIR. Thin-film chips for NASA');
    expect(nameCase('DOD SUPPLY LLC')).toBe('DoD Supply LLC');
  });

  it('titles an opened award without lowering the company, and shows the company where the record has no summary', () => {
    render(
      <GovAwardsView
        awards={[
          award('usa-1', { recipient: 'LOCKHEED MARTIN CORP', tickers: ['LMT'], summary: 'U.S. ARMY TEAMING WITH LOCKHEED MARTIN. MORE.' }),
          award('usa-2', { summary: '', amountUsd: 1_000, amount: '$1K' }),
        ]}
        companies={{ LMT: 'Lockheed Martin', AMSC: 'American Superconductor' }}
        readStatus="complete"
      />,
    );
    const rows = within(screen.getByRole('region', { name: 'US government awards' })).getAllByRole('listitem');
    expect(rows[0].textContent).toContain('U.S. Army teaming with Lockheed Martin. More.');
    expect(rows[1].textContent).toContain('American Superconductor');
    fireEvent.click(screen.getByRole('button', { name: /US\$5M/ }));
    expect(screen.getByRole('dialog', { name: 'U.S. Army teaming with Lockheed Martin' })).toBeTruthy();
  });
});
