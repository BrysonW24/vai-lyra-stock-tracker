// @vitest-environment jsdom
/**
 * legal-page-v3.html: "A link from elsewhere to a section opens that section." The full text is folded, so a link
 * to a section's anchor has to open its fold, or the reader lands on a closed heading.
 */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }));

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

const fold = (id: string) => document.getElementById(id) as HTMLDetailsElement;
const openFolds = () => Array.from(document.querySelectorAll('details')).filter((each) => each.open).map((each) => each.id);

async function privacyAt(address: string) {
  window.history.replaceState(null, '', address);
  const { default: PrivacyPage } = await import('@/app/privacy/page');
  return render(<PrivacyPage />);
}

describe('a link to a section of a legal page', () => {
  it('opens that section as the page arrives, and no other', async () => {
    await privacyAt('/privacy#your-rights');
    expect(openFolds()).toEqual(['your-rights']);
  });

  it('opens nothing when the address names no section, a section that is not there, or cannot be read', async () => {
    for (const address of ['/privacy', '/privacy#nowhere', '/privacy#%E0%A4%A', '/privacy#legal-full-text']) {
      await privacyAt(address);
      expect(openFolds(), address).toEqual([]);
      cleanup();
    }
  });

  it('opens the section Back or Forward lands on, and leaves open what the reader opened', async () => {
    await privacyAt('/privacy');
    fold('what-we-collect').open = true;
    window.history.replaceState(null, '', '/privacy#changes-contact');
    fireEvent(window, new PopStateEvent('popstate'));
    expect(openFolds()).toEqual(['what-we-collect', 'changes-contact']);
    window.history.replaceState(null, '', '/privacy#how-we-use-it');
    fireEvent(window, new HashChangeEvent('hashchange'));
    expect(openFolds()).toEqual(['what-we-collect', 'how-we-use-it', 'changes-contact']);
  });

  it('opens the section a link on the page itself points at, and ignores a link to another page', async () => {
    window.history.replaceState(null, '', '/privacy');
    const { default: PrivacyPage } = await import('@/app/privacy/page');
    render(
      <>
        <a href="/privacy#your-rights">Here</a>
        <a href="/terms#your-rights">Elsewhere</a>
        <PrivacyPage />
      </>,
    );
    fireEvent.click(document.querySelector('a[href="/terms#your-rights"]')!);
    expect(openFolds()).toEqual([]);
    fireEvent.click(document.querySelector('a[href="/privacy#your-rights"]')!);
    expect(openFolds()).toEqual(['your-rights']);
  });

  it('stops listening once the page is gone', async () => {
    const { unmount } = await privacyAt('/privacy');
    unmount();
    window.history.replaceState(null, '', '/privacy#your-rights');
    expect(() => fireEvent(window, new PopStateEvent('popstate'))).not.toThrow();
  });
});
