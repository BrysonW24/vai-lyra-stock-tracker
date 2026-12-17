// @vitest-environment jsdom
/**
 * Learn on the kit (UI uplift, 17 Dec; learn-home.html): today's lesson first, then the glossary and the
 * topics as rows that open in place. Nothing a reader could reach before is lost: a topic link still
 * lands on its topic, and the walkthrough's glossary link still opens the glossary.
 */
import { act, cleanup, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

let params = new URLSearchParams();
vi.mock('next/navigation', () => ({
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
});

async function open(search: Record<string, string> = {}) {
  params = new URLSearchParams(search);
  return render(<>{await EducationPage({ searchParams: Promise.resolve(search) })}</>);
}

const rowNamed = (name: string) => screen.getByText(name).closest('details') as HTMLDetailsElement;

describe('/education', () => {
  it('opens on the lesson, with the glossary and the topics as closed rows that say what they hold', async () => {
    await open();
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Guides']);
    const lookUp = screen.getByRole('region', { name: 'Look something up' });
    expect(within(lookUp).getByText('4 terms')).toBeTruthy();
    expect(within(lookUp).getByText(`${EDUCATION_MODULES.length} topics`, { selector: 'summary span span' })).toBeTruthy();
    expect(rowNamed('Glossary').open).toBe(false);
    expect(rowNamed('All topics').open).toBe(false);
    // Closed is not gone: the glossary and every topic are still on the page.
    expect(screen.getByRole('region', { name: 'Lyra glossary' })).toBeTruthy();
    expect(screen.getByPlaceholderText('Search topics...')).toBeTruthy();
  });

  it('opens the topics row on the topic a link names', async () => {
    const topic = EDUCATION_MODULES[3];
    await open({ module: topic.id });
    expect(rowNamed('All topics').open).toBe(true);
    // The topic opens on its short name; the long form is the label under it.
    expect(screen.getByRole('heading', { level: 2, name: topic.title.replace(/\s*\(.*\)$/, '') })).toBeTruthy();
    expect(screen.getByRole('dialog').textContent).toContain(topic.category);
  });

  it('leaves the topics row closed for a name that is not a topic', async () => {
    await open({ module: 'not-a-topic' });
    expect(rowNamed('All topics').open).toBe(false);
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
