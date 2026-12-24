// @vitest-environment jsdom
/** How feedback works, wherever a reader meets it: drawn where feedback becomes a GitHub issue, and nowhere else. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SupportPage from '@/app/support/page';
import { ExploreMenu } from '@/components/ExploreMenu';
import { HowLyraWorks } from '@/components/HowLyraWorks';
import { ProductTour } from '@/components/ProductTour';
import { FeedbackCard } from '@/components/feedback/FeedbackCard';
import { FEEDBACK_POSTED_EVENT, feedbackCardDone, putFeedbackCardAway } from '@/lib/feedback/device';
import { OPEN_LAUNCHER_EVENT, type LauncherRequest } from '@/lib/launcher-events';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, back: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));

let publicRepo: string | null;
const opened: string[] = [];
const onOpen = (event: Event) => void opened.push((event as CustomEvent<LauncherRequest>).detail.slot);

beforeEach(() => {
  window.localStorage.clear();
  opened.length = 0;
  publicRepo = 'owner/repo';
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, publicRepo, privateContact: false }) })));
  window.addEventListener(OPEN_LAUNCHER_EVENT, onOpen);
});
afterEach(() => {
  cleanup();
  window.removeEventListener(OPEN_LAUNCHER_EVENT, onOpen);
  vi.unstubAllGlobals();
});

const steps = (name: string) => within(screen.getByRole('list', { name })).getAllByRole('listitem').map((step) => step.textContent);
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe("the tour's last card", () => {
  it('is a fourth card, about feedback, and points at Explore while Ask anything still points at Ask', () => {
    render(
      <>
        <button type="button" aria-label="Ask Lyra">Ask</button>
        <button type="button" data-tour="explore">Explore</button>
        <ProductTour feedback />
      </>,
    );
    const box = (left: number) => () => ({ left, top: 0, width: 60, height: 60 }) as DOMRect;
    screen.getByRole('button', { name: 'Ask Lyra', hidden: true }).getBoundingClientRect = box(10);
    screen.getByText('Explore').getBoundingClientRect = box(200);
    const lit = () => document.querySelector<HTMLElement>('[aria-hidden][style*="left"]')?.style.left;
    press('Next');
    press('Next');
    expect(screen.getByRole('heading', { name: 'Ask anything' })).toBeTruthy();
    expect(lit()).toBe('10px');
    expect(screen.getByRole('button', { name: 'Skip tour' })).toBeTruthy();
    press('Next');
    expect(screen.getByRole('dialog', { name: 'Quick tour, 4 of 4' })).toBeTruthy();
    expect(lit()).toBe('200px');
    expect(steps('How feedback works')).toEqual(['Write it', 'See it first', 'Post it', 'Follow it']);
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy();
  });

  it('closes for good before it opens the sheet, because the tour holds every sheet back', async () => {
    render(<ProductTour feedback />);
    for (let i = 0; i < 3; i++) press('Next');
    press('Send feedback');
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(opened).toEqual(['feedback']));
    expect(window.localStorage.getItem('lyra.tourSeen')).toBe('true');
  });
});

describe('the beta row on Home', () => {
  beforeEach(() => window.localStorage.setItem('lyra.tourSeen', 'true'));

  it('is one slim row that opens the sheet, and stays until it is closed', () => {
    const page = render(<FeedbackCard />);
    // One row: its words and its close, with no diagram and no second button.
    expect(page.container.textContent).toBe('Lyra is in beta: tell us what should change');
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(2);
    press('Lyra is in beta: tell us what should change');
    expect(opened).toEqual(['feedback']);
    fireEvent.click(screen.getByRole('button', { name: /^Close/ }));
    expect(page.container.textContent).toBe('');
    page.unmount();
    expect(render(<FeedbackCard />).container.textContent).toBe('');
  });

  it('goes once something is posted, from here or from another page', () => {
    const page = render(<FeedbackCard />);
    act(() => { window.dispatchEvent(new Event(FEEDBACK_POSTED_EVENT)); });
    expect(page.container.textContent).toBe('');
    expect(feedbackCardDone()).toBe(false);
    putFeedbackCardAway();
    expect(feedbackCardDone()).toBe(true);
  });

  it('waits for the tour', () => {
    window.localStorage.removeItem('lyra.tourSeen');
    expect(render(<FeedbackCard />).container.textContent).toBe('');
  });
});

describe('where a reader looks for help', () => {
  it('Support starts with the three steps, and keeps email, the questions, the legal pages and deletion', async () => {
    render(<SupportPage />);
    // Until Lyra knows where feedback goes it promises no link.
    expect(screen.queryByText(/GitHub|How feedback works/)).toBeNull();
    expect(await screen.findByRole('heading', { name: 'How feedback works' })).toBeTruthy();
    expect(steps('How feedback works').map((step) => step?.split('Show the price')[0])).toEqual(['Write it', expect.stringContaining('See what will be public'), 'Post it, and get its number#1512Open']);
    expect(screen.getByRole('link', { name: /Your feedback/ }).getAttribute('href')).toBe('/feedback');
    // Support has no app shell, so its Ask row brings Ask with it.
    fireEvent.click(screen.getByRole('button', { name: /Or ask Lyra/ }));
    // Cold-loading the real lazy chat module can outlast Testing Library's default wait.
    const chat = await screen.findByRole('dialog', { name: 'Lyra copilot chat' }, { timeout: 5000 });
    fireEvent.click(within(chat).getByLabelText('Close'));
    expect(screen.queryByRole('dialog', { name: 'Lyra copilot chat' })).toBeNull();
    expect(screen.getByRole('link', { name: /Email support/ }).getAttribute('href')).toBe('mailto:support@vivacityai.com.au');
    for (const kept of ['support@vivacityai.com.au', 'Common questions', 'Delete your data', 'Privacy policy', 'Terms of service', 'Disclaimer']) expect(screen.getAllByText(kept).length).toBeGreaterThan(0);
    press('Send feedback');
    expect(await screen.findByRole('button', { name: 'Post it on GitHub' })).toBeTruthy();
  });

  it('Support opens in its new layout where the build knew, keeps it when the answer cannot be read, and drops it when feedback is off', async () => {
    vi.stubEnv('GITHUB_FEEDBACK_REPO', 'owner/repo');
    vi.stubEnv('GITHUB_FEEDBACK_TOKEN', 'test-token');
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const page = render(<SupportPage />);
    expect(screen.getByRole('heading', { name: 'How feedback works' })).toBeTruthy();
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole('heading', { name: 'How feedback works' })).toBeTruthy();
    page.unmount();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, publicRepo: null, privateContact: false }) })));
    render(<SupportPage />);
    await waitFor(() => expect(screen.queryByText('How feedback works')).toBeNull());
    vi.unstubAllEnvs();
  });

  it('How Lyra works has the same steps first, with the list one tap away', () => {
    render(<HowLyraWorks feedback />);
    const sections = screen.getByRole('region', { name: 'Sections' });
    expect(sections.querySelector('details')!.textContent).toMatch(/^How feedback works/);
    expect(document.getElementById('feedback')!.textContent).toContain('See what will be public');
    expect(document.getElementById('feedback')!.querySelector('a')!.getAttribute('href')).toBe('/feedback');
  });

  it('Explore has Your feedback beside Send feedback, and a search finds it', () => {
    render(<ExploreMenu items={[]} buckets={[]} isActive={() => false} pinned={[]} onNavigate={() => {}} onFeedback={() => {}} yourFeedback />);
    expect(screen.getByRole('link', { name: 'Your feedback' }).getAttribute('href')).toBe('/feedback');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'your feed' } });
    expect(screen.getByRole('link', { name: 'Your feedback' })).toBeTruthy();
  });
});

describe('where feedback is not posted on GitHub', () => {
  it('no page, card or menu says it is', async () => {
    publicRepo = null;
    render(
      <>
        <SupportPage />
        <HowLyraWorks />
        <ExploreMenu items={[]} buckets={[]} isActive={() => false} pinned={[]} onNavigate={() => {}} onFeedback={() => {}} />
      </>,
    );
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByText('We aim to reply within two business days')).toBeTruthy();
    expect(screen.queryByText(/How feedback works|Your feedback|on GitHub/)).toBeNull();
    cleanup();
    render(<ProductTour />);
    expect(screen.getByRole('dialog', { name: 'Quick tour, 1 of 3' })).toBeTruthy();
  });
});
