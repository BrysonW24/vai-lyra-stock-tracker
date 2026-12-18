// @vitest-environment jsdom
/**
 * Learn on the kit (UI uplift, 17 Dec; learn-home.html): today's lesson first, then the glossary as a row
 * that opens in place and All topics as a row to its own page (learn-topic.html). Nothing a reader could
 * reach before is lost: an older topic link goes to its topic's page, and the walkthrough's glossary link
 * still opens the glossary.
 */
import { act, cleanup, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

let params = new URLSearchParams();
const redirect = vi.fn((to: string) => {
  throw new Error(`redirect ${to}`);
});
vi.mock('next/navigation', () => ({
  redirect: (to: string) => redirect(to),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/education',
  useSearchParams: () => params,
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));

import EducationPage from '@/app/education/page';
import { EDUCATION_MODULES } from '@/lib/education';

afterEach(() => {
  cleanup();
  params = new URLSearchParams();
  window.location.hash = '';
  redirect.mockClear();
});

async function open(search: Record<string, string> = {}) {
  params = new URLSearchParams(search);
  return render(<>{await EducationPage({ searchParams: Promise.resolve(search) })}</>);
}

const rowNamed = (name: string) => screen.getByText(name).closest('details') as HTMLDetailsElement;

describe('/education', () => {
  it('opens on the lesson, with the glossary as a closed row and All topics as a row to its own page', async () => {
    await open();
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Guides']);
    const lookUp = screen.getByRole('region', { name: 'Look something up' });
    expect(within(lookUp).getByText('4 terms')).toBeTruthy();
    expect(rowNamed('Glossary').open).toBe(false);
    const topics = within(lookUp).getByRole('link', { name: /All topics/ });
    expect(topics.getAttribute('href')).toBe('/education/topics');
    expect(topics.textContent).toContain(`${EDUCATION_MODULES.length} topics`);
    // Closed is not gone: the glossary is still on the page.
    expect(screen.getByRole('region', { name: 'Lyra glossary' })).toBeTruthy();
  });

  it('sends an older link that names a topic to that topic\'s page', async () => {
    const topic = EDUCATION_MODULES[3];
    await expect(open({ module: topic.id })).rejects.toThrow(`redirect /education/topics/${topic.id}`);
  });

  it('stays on Learn for a name that is not a topic', async () => {
    await open({ module: 'not-a-topic' });
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Guides']);
  });

  it('opens the glossary row when the address points at the glossary', async () => {
    window.location.hash = '#glossary';
    await open();
    expect(rowNamed('Glossary').open).toBe(true);
  });

  it('opens the glossary row when the walkthrough link is followed later', async () => {
    await open();
    expect(rowNamed('Glossary').open).toBe(false);
    act(() => {
      window.location.hash = '#glossary';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(rowNamed('Glossary').open).toBe(true);
  });
});
