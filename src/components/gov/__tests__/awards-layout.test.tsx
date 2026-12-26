// @vitest-environment jsdom
/** Government contracts as explore-awards.html draws it: who the award names, its own view when opened, and the failed read. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GovAwardsView } from '@/components/gov/GovAwardsView';
import { firstSentence, nameCase, sentenceCase } from '@/components/simple/award-text';
import type { GovAward } from '@/lib/gov-awards';

// The opened award is kept on the history entry, so each test starts from a plain one.
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '');
});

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

  it('says the date beside an award is the day its work begins, on its row and opened', () => {
    render(<GovAwardsView awards={[award('usa-1'), award('usa-2', { date: '1970-01-01' })]} readStatus="complete" />);
    const rows = within(screen.getByRole('region', { name: 'US government awards' })).getAllByRole('listitem');
    expect(rows[0].textContent).toMatch(/Work from 24 Sept? 2025/);
    expect(rows[1].textContent).toContain('Start date unavailable');
    fireEvent.click(within(rows[0]).getByRole('button'));
    expect(document.body.textContent).toMatch(/Contract · Work from 24 Sept? 2025/);
  });

  it('never says the work has started when its day is still to come', () => {
    render(<GovAwardsView awards={[award('usa-1', { date: '2099-01-05' })]} readStatus="complete" />);
    const row = within(screen.getByRole('region', { name: 'US government awards' })).getAllByRole('listitem')[0];
    expect(row.textContent).toContain('Work from 5 Jan 2099');
    fireEvent.click(within(row).getByRole('button'));
    expect(document.body.textContent).toContain('Contract · Work from 5 Jan 2099');
    expect(document.body.textContent).not.toMatch(/Started/i);
  });

  it('heads the list with the page name, what it lists, and a back arrow', () => {
    render(<GovAwardsView awards={[award('usa-1')]} readStatus="complete" />);
    expect(screen.getAllByRole('heading', { level: 1 }).map((heading) => heading.textContent)).toEqual(['Government contracts']);
    expect(screen.getByText('US contracts to companies Lyra follows')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/');
  });

  it('opens an award as its own view, under its own first sentence with who it names, and Back returns to its row', async () => {
    render(<GovAwardsView awards={[award('usa-1')]} companies={{ AMSC: 'American Superconductor' }} industries={{ AMSC: 'Power' }} readStatus="complete" />);
    fireEvent.click(screen.getByRole('button', { name: /US\$5M/ }));
    // The award takes the list's place: one title on the screen, and no list behind it.
    expect(screen.getAllByRole('heading', { level: 1 }).map((heading) => heading.textContent)).toEqual(['Superconductor motor']);
    expect(screen.queryByRole('region', { name: 'US government awards' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    const drawer = screen.getByRole('group', { name: 'Superconductor motor' });
    expect(document.activeElement).toBe(drawer);
    expect(within(drawer).getByText('AMSC · American Superconductor · Power')).toBeTruthy();
    // Described as is the record's own words, in sentence case; the source link holds the record as filed.
    expect(within(drawer).getByText('Superconductor motor. Phases I, II and III.')).toBeTruthy();
    expect(within(drawer).getByText('Open on USAspending', { exact: false })).toBeTruthy();
    fireEvent.click(within(drawer).getByRole('button', { name: 'Back' }));
    expect(screen.getAllByRole('heading', { level: 1 }).map((heading) => heading.textContent)).toEqual(['Government contracts']);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /US\$5M/ }));
    // The arrow also steps the device's history back off the award's entry, so its own Back leaves the page next.
    await waitFor(() => expect(window.history.state).toBeNull());
    expect(screen.getByRole('region', { name: 'US government awards' })).toBeTruthy();
  });

  it('returns to the list when the device goes back, and opens the award again when it goes forward', () => {
    render(<GovAwardsView awards={[award('usa-1')]} readStatus="complete" />);
    fireEvent.click(screen.getByRole('button', { name: /US\$5M/ }));
    expect(window.history.state).toMatchObject({ lyraAward: 'usa-1' });
    fireEvent(window, new PopStateEvent('popstate', { state: null }));
    expect(screen.getByRole('region', { name: 'US government awards' })).toBeTruthy();
    fireEvent(window, new PopStateEvent('popstate', { state: { lyraAward: 'usa-1' } }));
    expect(screen.getByRole('group', { name: 'Superconductor motor' })).toBeTruthy();
    // A reload on an opened award keeps it open.
    cleanup();
    window.history.replaceState({ lyraAward: 'usa-1' }, '');
    render(<GovAwardsView awards={[award('usa-1')]} readStatus="complete" />);
    expect(screen.getByRole('group', { name: 'Superconductor motor' })).toBeTruthy();
    // An award that is not on this list opens nothing.
    fireEvent(window, new PopStateEvent('popstate', { state: { lyraAward: 'usa-99' } }));
    expect(screen.getByRole('region', { name: 'US government awards' })).toBeTruthy();
  });

  it('draws the count, short chip names and a source line under the opened award', () => {
    const { container } = render(<GovAwardsView awards={[award('usa-1')]} themes={{ grid: 'Defence & Drones' }} readStatus="complete" fetchedAt="2026-12-10T00:00:00Z" />);
    expect(container.textContent).toContain('United States');
    expect(container.textContent).not.toContain('Live:');
    expect(screen.getByRole('button', { name: 'Defence' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /US\$5M/ }));
    const drawer = screen.getByRole('group', { name: 'Superconductor motor' });
    // Found by address: jsdom throws resolving styles for a role lookup inside this view.
    expect(drawer.querySelector('a[href="/account/how-it-works"]')?.textContent).toBe('How it works');
    const source = drawer.querySelector('a[data-source-link="link"]');
    expect(source?.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-10T00:00:00Z');
    expect(drawer.querySelector('p time')?.getAttribute('datetime')).toBe('2026-12-10T00:00:00Z');
    expect(drawer.textContent).toContain('USAspending, read');
    expect(drawer.textContent).not.toContain('Record read');
  });

  it('says plainly that the read failed, shows nothing stale, and offers Try again across the width', () => {
    render(<GovAwardsView awards={[award('usa-1')]} readStatus="failed" fetchedAt="2026-12-10T00:00:00Z" />);
    // explore-awards.html "Could not load": the header says so, one red notice, Try again, and the source that failed.
    expect(screen.getAllByRole('heading', { level: 1 }).map((heading) => heading.textContent)).toEqual(['Government contracts']);
    expect(screen.getByText('Could not load')).toBeTruthy();
    expect(screen.queryByText('US contracts to companies Lyra follows')).toBeNull();
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/');
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('This page did not load.');
    expect(alert.textContent).toContain('Nothing is shown rather than something out of date.');
    expect(screen.queryByText(/Superconductor motor/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' }).className).toContain('w-full');
    const tried = screen.getByText('USAspending could not be read', { exact: false });
    expect(tried.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-10T00:00:00Z');
    expect(tried.querySelector('a[href="/account/how-it-works"]')?.textContent).toBe('How it works');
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
    expect(screen.getByRole('heading', { level: 1, name: 'U.S. Army teaming with Lockheed Martin' })).toBeTruthy();
  });
});

describe('a source that does not answer', () => {
  it('shows the last good awards with the day they were read', () => {
    render(<GovAwardsView awards={[award('usa-1')]} readStatus="complete" fetchedAt="2026-12-22T23:00:00Z" sourceSilent />);
    const note = screen.getByRole('status');
    expect(note.textContent).toContain('USAspending did not answer just now.');
    expect(note.textContent).toContain('These awards were read');
    expect(note.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-22T23:00:00Z');
    expect(note.querySelector('time')?.textContent).toMatch(/2[23] Dec/);
    expect(document.querySelector('[data-award="usa-1"]')).toBeTruthy();
    expect(screen.queryByText('No live awards yet')).toBeNull();
  });

  it('with none kept, names the source that did not answer', () => {
    render(<GovAwardsView readStatus="failed" fetchedAt="2026-12-22T23:00:00Z" />);
    expect(screen.getByRole('alert').textContent!.replace(/\s+/g, ' ')).toContain('USAspending did not answer.');
    expect(screen.queryByText('No live awards yet')).toBeNull();
  });

  it.each([[true, 'Still reading USAspending', '4 of 30 companies read so far.'], [false, 'Not every company could be read', 'The rest did not answer.']])('a part with no matches never says there are none (still reading: %s)', (stillReading, headline, line) => {
    render(<GovAwardsView readStatus="partial" recipientsSucceeded={4} recipientsQueried={30} stillReading={stillReading} />);
    expect(screen.getByText(headline)).toBeTruthy();
    expect(document.body.textContent).toContain(line);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText('No live awards yet')).toBeNull();
  });
});
