// @vitest-environment jsdom
/**
 * Learn on the kit (UI uplift, 17 Dec; learn-home.html): today's lesson first, then the Glossary and All
 * topics as rows to their own pages (learn-glossary.html, learn-topic.html). Nothing a reader could reach
 * before is lost: an older topic link goes to its topic's page, and an older #glossary link goes to the
 * glossary.
 */
import { act, cleanup, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

let params = new URLSearchParams();
const replace = vi.fn();
const redirect = vi.fn((to: string) => {
  throw new Error(`redirect ${to}`);
});
vi.mock('next/navigation', () => ({
  redirect: (to: string) => redirect(to),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace, back: vi.fn() }),
  usePathname: () => '/education',
  useSearchParams: () => params,
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));

import EducationPage from '@/app/education/page';
import { OpenOnHash } from '@/components/education/OpenOnHash';
import { EDUCATION_MODULES } from '@/lib/education';
import { GLOSSARY_TERM_COUNT } from '@/lib/glossary';

afterEach(() => {
  cleanup();
  params = new URLSearchParams();
  window.location.hash = '';
  redirect.mockClear();
  replace.mockClear();
});

async function open(search: Record<string, string> = {}) {
  params = new URLSearchParams(search);
  return render(<>{await EducationPage({ searchParams: Promise.resolve(search) })}</>);
}

describe('/education', () => {
  it('opens on the lesson, with the Glossary and All topics as rows to their own pages', async () => {
    await open();
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Guides']);
    const lookUp = screen.getByRole('region', { name: 'Look something up' });
    const glossary = within(lookUp).getByRole('link', { name: /Glossary/ });
    expect(glossary.getAttribute('href')).toBe('/education/glossary');
    expect(glossary.textContent).toContain(`${GLOSSARY_TERM_COUNT} terms`);
    const topics = within(lookUp).getByRole('link', { name: /All topics/ });
    expect(topics.getAttribute('href')).toBe('/education/topics');
    // The count at the end of the row, as drawn: "All topics  21".
    expect(topics.textContent).toBe(`All topics${EDUCATION_MODULES.length}`);
  });

  it('sends an older link that names a topic to that topic\'s page', async () => {
    const topic = EDUCATION_MODULES[3];
    await expect(open({ module: topic.id })).rejects.toThrow(`redirect /education/topics/${topic.id}`);
  });

  it('stays on Guides for a name that is not a topic', async () => {
    await open({ module: 'not-a-topic' });
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Guides']);
  });

  it('sends an older link to #glossary to the glossary page when followed later, through the router', async () => {
    await open();
    expect(replace).not.toHaveBeenCalled();
    act(() => {
      window.location.hash = '#glossary';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(replace).toHaveBeenCalledWith('/education/glossary');
  });

  it('replaces the address outright when the page opens on #glossary', () => {
    const replaceOnLoad = vi.fn();
    window.location.hash = '#glossary';
    render(<OpenOnHash id="glossary" href="/education/glossary" replaceOnLoad={replaceOnLoad} />);
    expect(replaceOnLoad).toHaveBeenCalledWith('/education/glossary');
    expect(replace).not.toHaveBeenCalled();
  });
});
