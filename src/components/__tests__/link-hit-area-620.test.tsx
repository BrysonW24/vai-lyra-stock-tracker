// @vitest-environment jsdom
/**
 * Row 620: at 768px the ticker links on the radar and the "ABS release" links on the economy page were
 * 17px high. Each link gets a 44px minimum height below the desktop width (lg), where the table is still
 * touched; on a desktop the rows keep their size.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignalTable } from '@/components/SignalTable';
import { SourceList } from '@/components/economy/EconomyReport';
import { demoDashboardData } from '@/lib/demo-data';
import type { EconomyIndicator } from '@/lib/economy/types';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => installMemoryStorage());
afterEach(cleanup);

const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);

describe('44px link hit areas at tablet width (row 620)', () => {
  it('every ticker link in the radar table is 44px high below lg', () => {
    const { container } = render(<SignalTable signals={demoDashboardData.signals} />);
    const links = [...container.querySelectorAll('[data-view="table"] a[href^="/tickers/"]')];
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(classesOf(link)).toContain('max-lg:min-h-11');
  });

  it('every "release" link on the economy page is 44px high below lg (phone and tablet)', () => {
    const indicators = ['gdp', 'cpi', 'wages'].map((id) => ({
      id, label: id, seriesKey: `${id}-series`, period: '2026-Q2', annualSpan: '', agency: 'ABS', sourceUrl: `https://www.abs.gov.au/${id}`,
    })) as unknown as EconomyIndicator[];
    const { container } = render(<SourceList indicators={indicators} />);
    const links = [...container.querySelectorAll('a[href^="https://www.abs.gov.au"]')];
    expect(links.length).toBe(3);
    for (const link of links) {
      expect(link.textContent).toContain('ABS release');
      // max-md covers a phone (the phone-fit test looks for it); md:max-lg covers 768.
      expect(classesOf(link)).toEqual(expect.arrayContaining(['max-md:min-h-11', 'md:max-lg:min-h-11']));
    }
  });
});
