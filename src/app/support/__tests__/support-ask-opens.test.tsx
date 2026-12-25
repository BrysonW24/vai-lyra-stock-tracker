// @vitest-environment jsdom
/**
 * Support's "Or ask Lyra" row brings Ask only when pressed. While its code arrives the row says Opening, and when it
 * never arrives the row says so and a second press tries again: a press is never met with nothing.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, back: () => {} }), usePathname: () => '/support', useSearchParams: () => new URLSearchParams() }));

beforeEach(() => {
  // Where feedback goes cannot be asked here, so the page keeps the build's answer.
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
});
afterEach(() => {
  cleanup();
  vi.doUnmock('@/components/chat/ChatWidget');
  vi.resetModules();
  vi.unstubAllGlobals();
});

const row = () => screen.getByRole('button', { name: /Or ask Lyra/ });
/** The row's words: its name, then what it says under it. */
const says = () => row().textContent ?? '';
async function page() {
  const { SupportBody } = await import('../SupportBody');
  render(<SupportBody issuesOnAtBuild questions={null} yourData={null} />);
}

describe("Support's Ask row", () => {
  it('says Opening while its code arrives', async () => {
    vi.doMock('@/components/chat/ChatWidget', () => new Promise(() => {}));
    await page();
    expect(says()).toContain('"Raise this for me"');
    fireEvent.click(row());
    expect(says()).toContain('Opening');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says it did not open when the code never arrives, and opens on the next press', async () => {
    vi.doMock('@/components/chat/ChatWidget', () => {
      throw new Error('did not load');
    });
    await page();
    fireEvent.click(row());
    await vi.waitFor(() => expect(says()).toContain('That did not open: press to try again'));

    vi.doMock('@/components/chat/ChatWidget', () => ({ ChatWidget: ({ open }: { open: boolean }) => (open ? <div role="dialog" aria-label="Ask" /> : null) }));
    fireEvent.click(row());
    expect(await screen.findByRole('dialog', { name: 'Ask' })).toBeTruthy();
    expect(says()).toContain('"Raise this for me"');
  });
});
