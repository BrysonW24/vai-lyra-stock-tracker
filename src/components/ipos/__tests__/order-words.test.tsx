// @vitest-environment jsdom
/** The line above the IPO list says the order it really runs in: per tab on a phone, per column on the table, blank-cheque and missing figures last. */
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IpoExplorer } from '@/components/ipos/IpoExplorer';
import { getIpos } from '@/lib/ipos';

vi.mock('@/components/SourceFavicon', () => ({ SourceFavicon: () => null }));
vi.mock('@/components/RotatingFaces', () => ({ RotatingFaces: ({ faces }: { faces: ReactNode[] }) => <div>{faces}</div> }));
vi.mock('@/components/ipos/IpoDrawer', () => ({ IpoDrawer: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

afterEach(cleanup);

describe('IPO list order words', () => {
  it('names the open tab on a phone and says what always comes last', () => {
    const { container } = render(<IpoExplorer ipos={getIpos()} source="live" updatedAt={null} />);
    const phone = container.querySelector('span.md\\:hidden');
    expect(phone?.textContent).toBe('Newest first. Missing figures and blank-cheque companies come last.');
    fireEvent.click(screen.getByRole('radio', { name: 'Upcoming' }));
    expect(container.querySelector('span.md\\:hidden')?.textContent).toBe('Soonest first. Missing figures and blank-cheque companies come last.');
  });
  it('names the order per column on the table', () => {
    const { container } = render(<IpoExplorer ipos={getIpos()} source="live" updatedAt={null} />);
    expect(container.querySelector('span.max-md\\:hidden')?.textContent).toMatch(/Upcoming listings first, soonest first, then those that have traded, newest first\. Missing figures and blank-cheque companies come last\./);
  });
});
