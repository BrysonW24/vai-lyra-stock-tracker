// @vitest-environment jsdom
/** The glossary page (learn-glossary-v3.html): Back to Learn, four terms drawn, and a row for each of the rest. */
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
    const drawn = ['Score', 'Band', 'Level', 'Reading'];
    for (const { term, meaning } of GLOSSARY.filter((entry) => drawn.includes(entry.term))) {
      const card = screen.getByRole('region', { name: term });
      expect(within(card).getAllByRole('img'), term).toHaveLength(1);
      expect(within(card).getByText(meaning)).toBeTruthy();
    }
    expect(screen.getByText('The figures in these pictures are examples.')).toBeTruthy();
    const rows = within(screen.getByRole('region', { name: 'More terms' })).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual(GLOSSARY.filter(({ term }) => !drawn.includes(term)).map(({ term, meaning }) => `${term}${meaning}`));
    expect(screen.getByText('The words Lyra and its lessons use, in plain terms.')).toBeTruthy();
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/education']);
  });
});
