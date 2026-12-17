// @vitest-environment jsdom
/** /ipos rows write the day out, older listings sit under "Earlier", and the drawer reads status and unknown profit honestly. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/ipos' }));

import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { getIpos } from '@/lib/ipos';
import { writtenDay } from '@/lib/written-day';

afterEach(cleanup);

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const base = getIpos()[0]!;
const make = (patch: Record<string, unknown>, symbol: string) => ({ ...base, symbol, companyName: `${symbol} Co`, status: 'recent', ...patch }) as ReturnType<typeof getIpos>[number];
const view = (ipos: ReturnType<typeof getIpos>) => render(<IpoExplorer ipos={ipos} source="live" updatedAt="2026-12-09T00:00:00Z" />);

describe('writtenDay', () => {
  it('writes a plain day out and leaves anything else alone', () => {
    expect(writtenDay('2026-07-31')).toBe('31 Jul 2026');
    expect(writtenDay('TBD')).toBe('TBD');
  });
});

describe('/ipos rows and drawer', () => {
  it('prints no ISO day on a row, in the table or on a phone card', () => {
    const { container } = view([make({ ipoDate: '2026-07-31' }, 'AAA')]);
    expect(container.textContent).toContain('31 Jul 2026');
    expect(container.textContent).not.toContain('2026-07-31');
  });

  it('puts listings older than the 90 days under an Earlier heading once Show all is pressed', () => {
    const ipos = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'].map((s, n) => make({ ipoDate: daysAgo(n + 2) }, s)).concat([make({ ipoDate: daysAgo(200) }, 'OLD')]);
    view(ipos);
    expect(screen.queryByText('Earlier')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 7' }));
    expect(screen.getAllByText('Earlier')).toHaveLength(1);
  });

  it('reads the drawer from the calendar status and calls unknown profit n/a, not Not yet', () => {
    view([make({ status: 'upcoming', ipoDate: '2020-01-02', profitable: null, netIncomeUsdM: undefined }, 'ZZZ')]);
    fireEvent.click(screen.getByRole('radio', { name: 'Upcoming' }));
    fireEvent.click(screen.getByText('ZZZ Co', { selector: '.md\\:hidden p' }));
    const dialog = document.body.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).toContain('Listed 2 Jan 2020');
    expect(dialog.textContent).not.toMatch(/Not yet/);
    expect(dialog.textContent).toContain('n/a');
  });
});
