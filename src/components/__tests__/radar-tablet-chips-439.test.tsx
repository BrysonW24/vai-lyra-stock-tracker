// @vitest-environment jsdom
/** Row 439 / V4-082: the radar's filter chips keep a 44px hit area on a tablet as well as a phone. */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SignalTable } from '@/components/SignalTable';
import { demoDashboardData } from '@/lib/demo-data';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));
afterEach(cleanup);

describe('radar chips on a tablet', () => {
  it('carry the tablet-range 44px classes', () => {
    installMemoryStorage();
    render(<SignalTable signals={demoDashboardData.signals} />);
    const chips = within(screen.getByRole('group', { name: 'Filter the radar' })).getAllByRole('button');
    for (const chip of chips) {
      const classes = (chip.getAttribute('class') ?? '').split(/\s+/);
      expect(classes).toContain('md:max-xl:min-h-11');
      expect(classes).toContain('md:max-xl:min-w-11');
    }
  });
});
