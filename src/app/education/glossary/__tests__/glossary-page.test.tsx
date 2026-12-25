// @vitest-environment jsdom
/** The glossary page (learn-glossary.html): Back to Learn, one row a term, and a foot line with no link. */
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GLOSSARY } from '@/lib/glossary';

vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({}) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }), usePathname: () => '/education/glossary' }));

afterEach(cleanup);

describe('/education/glossary', () => {
  it('lists every term with its meaning, and its only link is Back to Learn', async () => {
    const page = await import('@/app/education/glossary/page');
    render(<>{await page.default()}</>);
    expect(screen.getByRole('heading', { level: 1, name: 'Glossary' })).toBeTruthy();
    const rows = within(screen.getByRole('region', { name: 'Lyra glossary' })).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual(GLOSSARY.map(({ term, meaning }) => `${term}${meaning}`));
    expect(screen.getByText('The words Lyra and its lessons use, in plain terms.')).toBeTruthy();
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/education']);
  });
});
