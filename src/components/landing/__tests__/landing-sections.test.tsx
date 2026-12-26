// @vitest-environment jsdom
/** The landing page's sections (welcome.html, 21 Dec): what each one draws for an account and for Solo. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GOLDEN_CASES } from '@/lib/ai/eval/golden-cases';
import MODEL_POOL from '@/lib/ai/model-pool.json';
import { DEFAULT_POOL, parsePool } from '@/lib/ai/free-pool';
import { SUPPORTED_PROVIDERS } from '@/lib/ai/gateway';
import { STOCK_OPS_GUARDS } from '@/lib/ai/guardrails/engine';
import { RAN_STAGE_LABEL } from '@/lib/models/registry';
import { menuGroups, menuPages } from '@/lib/nav-pages';
import { AskLyra } from '../AskLyra';
import { DayWithLyra } from '../DayWithLyra';
import { GitHubHeaderLink, BuiltInTheOpen } from '../GitHubMark';
import { InCharge } from '../InCharge';
import { SelfDriving } from '../SelfDriving';
import { TheModels } from '../TheModels';
import { ToolBands } from '../ToolBands';
import { TwoWaysIn } from '../TwoWaysIn';
import { WhatItReads } from '../WhatItReads';
import { GITHUB_URL, answerChecks, candidateModelCount, daySteps, feedWall, freeModels, inCharge, levels, ownKeyMakers, sourceCards } from '../landing-facts';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }) }));

afterEach(cleanup);

const text = () => document.body.textContent ?? '';
const ask = (over: Partial<Parameters<typeof AskLyra>[0]> = {}) => (
  <AskLyra
    free={freeModels(parsePool(DEFAULT_POOL))}
    ownKey={ownKeyMakers(SUPPORTED_PROVIDERS)}
    checks={answerChecks(STOCK_OPS_GUARDS)}
    safetyTests={GOLDEN_CASES.length}
    modelsCompared={candidateModelCount(MODEL_POOL.candidates)}
    soloMode={false}
    {...over}
  />
);
const day = (soloMode: boolean, readsOn: boolean) => <DayWithLyra soloMode={soloMode} steps={daySteps({ soloMode, readsOn, morning: '09:00', evening: '21:00' })} />;

describe('the GitHub link', () => {
  it('is named for a screen reader in the header and goes to the repository', () => {
    render(
      <>
        <GitHubHeaderLink />
        <BuiltInTheOpen />
      </>,
    );
    const links = screen.getAllByRole('link');
    expect(links[0].getAttribute('aria-label')).toBe('Lyra on GitHub');
    for (const link of links) expect(link.getAttribute('href')).toBe(GITHUB_URL);
  });
});

describe('how far it drives itself', () => {
  it('opens a level into its status and words', () => {
    render(<SelfDriving levels={levels({ soloMode: true, run: 'not-run' })} />);
    fireEvent.click(screen.getByText('Messages you').closest('button')!);
    const sheet = screen.getByRole('dialog');
    expect(sheet.textContent).toContain('Off');
    expect(sheet.textContent).toContain('Solo cannot send alerts, so this is off here.');
  });
});

describe('what it reads', () => {
  it('lists each source by name one tap deeper, and the feed wall only when given one', () => {
    const cards = sourceCards({ finnhub: true, asxFeed: false, worldEvents: false });
    const { unmount } = render(<WhatItReads cards={cards} wall={feedWall()} soloMode={false} />);
    expect(screen.getByRole('list', { name: 'News and industry feeds Lyra reads' }).children.length).toBe(feedWall().length);
    expect(text()).toContain('Message');
    expect(document.querySelector('img[src="/logos/telegram.svg"]')).not.toBeNull();
    fireEvent.click(screen.getByText('Economy').closest('button')!);
    const sheet = screen.getByRole('dialog').textContent ?? '';
    for (const source of ['Reserve Bank of Australia', 'Australian Bureau of Statistics', 'US Treasury', 'Federal Reserve']) expect(sheet).toContain(source);
    expect(text()).not.toContain('37');
    unmount();
    render(<WhatItReads cards={cards} wall={[]} soloMode />);
    expect(screen.queryByRole('list', { name: 'News and industry feeds Lyra reads' })).toBeNull();
    expect(text()).toContain('Sample in Solo');
    // Solo cannot send a message: no Telegram mark, and the change shows in the app.
    expect(document.querySelector('img[src="/logos/telegram.svg"]')).toBeNull();
    expect(text()).not.toContain('Message');
    expect(text()).toContain('In the app');
  });
});

describe('the models', () => {
  it('gives each part its status from the registry, and says the slide draws the finished design', () => {
    render(<TheModels run="ran" />);
    expect(text()).not.toMatch(/not switched on/i);
    expect(text()).not.toMatch(/illustrative/i);
    fireEvent.click(screen.getByText('Look-alikes').closest('button')!);
    const sheet = screen.getByRole('dialog');
    expect(sheet.textContent).toContain(RAN_STAGE_LABEL['ew-m3-analogue']);
    expect(sheet.textContent).toContain('The slide below draws the finished design.');
    const slide = within(sheet).getByRole('img');
    expect(slide.getAttribute('src')).toContain('/landing/model-3-look-alikes.webp');
    expect(sheet.querySelector('figcaption')?.textContent).toContain('three closest past winners');
  });

  it('says the big-winner model did not clearly beat volatility alone, and makes no absolute claim about numbers', () => {
    const { container } = render(<TheModels run="ran" />);
    const card = Array.from(container.querySelectorAll('button')).find((b) => /doubl|winner/i.test(b.textContent ?? ''))!;
    fireEvent.click(card);
    const sheet = screen.getByRole('dialog').textContent ?? '';
    expect(sheet).toContain('Picking the most volatile stocks alone scored 1.40 times.');
    expect(sheet).toContain('The model did not clearly beat that.');
    const facts = JSON.stringify([levels({ soloMode: false, run: 'ran' }), levels({ soloMode: true, run: 'ran' }), inCharge(false), inCharge(true)]);
    expect(facts).not.toMatch(/never makes one up|did not come from them/);
  });

  it('keeps the slides off the page until a part is opened', () => {
    const { container } = render(<TheModels run="ran" />);
    expect(container.querySelector('img[src*="/landing/model-"]')).toBeNull();
  });

  it('opens a slide full size over its sheet, makes it larger and smaller, and gives the sheet back', () => {
    render(<TheModels run="ran" />);
    fireEvent.click(screen.getByText('Look-alikes').closest('button')!);
    const press = screen.getByRole('button', { name: /Look-alikes\. Open it full size/ });
    press.focus();
    fireEvent.click(press);
    const full = screen.getByRole('dialog', { name: 'Look-alikes, full size' });
    const slide = within(full).getByRole('img');
    expect(slide.getAttribute('src')).toContain('/landing/model-3-look-alikes.webp');
    expect(slide.style.width).toBe('1122px');
    fireEvent.click(within(full).getByRole('button', { name: 'Larger' }));
    expect(slide.style.width).toBe('1683px');
    fireEvent.click(within(full).getByRole('button', { name: 'Larger' }));
    expect(slide.style.width).toBe('2244px');
    expect(within(full).getByRole('button', { name: 'Larger' })).toHaveProperty('disabled', true);
    fireEvent.click(within(full).getByRole('button', { name: 'Smaller' }));
    expect(slide.style.width).toBe('1496px');
    // Escape closes the picture only: the sheet under it stays, with focus back on the picture.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Look-alikes, full size' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Look-alikes' })).toBeTruthy();
    expect(document.activeElement).toBe(press);
  });

  it('follows a pinch, and stops the browser enlarging the page', () => {
    render(<TheModels run="ran" />);
    fireEvent.click(screen.getByText('Look-alikes').closest('button')!);
    fireEvent.click(screen.getByRole('button', { name: /Open it full size/ }));
    const full = screen.getByRole('dialog', { name: 'Look-alikes, full size' });
    const pane = within(full).getByRole('group');
    const fingers = (gap: number) => ({ touches: [{ clientX: 100, clientY: 100 }, { clientX: 100 + gap, clientY: 100 }] });
    fireEvent.touchStart(pane, fingers(100));
    // fireEvent answers false when the page called preventDefault.
    expect(fireEvent.touchMove(pane, fingers(150))).toBe(false);
    expect(within(full).getByRole('img').style.width).toBe('1683px');
    fireEvent.touchEnd(pane, { touches: [] });
    expect(fireEvent.touchMove(pane, { touches: [{ clientX: 90, clientY: 90 }] })).toBe(true);
    expect(within(full).getByRole('img').style.width).toBe('1683px');
  });

  it('says not on where the engine has not run', () => {
    render(<TheModels run="not-run" />);
    expect(screen.getAllByText('Not on').length).toBeGreaterThanOrEqual(6);
  });
});

describe('Ask Lyra', () => {
  it('draws the free chain in order, the six checks and the three counts from the code', () => {
    render(ask());
    const chain = screen.getByRole('list', { name: 'The free models, in the order Lyra tries them' });
    expect(Array.from(chain.children).map((item) => item.querySelector('b')?.textContent)).toEqual(['Gemma 4', 'Qwen 3.8', 'GPT-OSS 120B', 'GPT-OSS 20B']);
    for (const words of ['No invented numbers', 'No advice', 'No hidden instructions', 'No secrets', 'No personal data', 'Safe content']) expect(text()).toContain(words);
    const counts = Array.from(document.querySelectorAll('dl > div')).map((row) => row.textContent);
    expect(counts).toEqual([`${STOCK_OPS_GUARDS.length}checks on every answer`, `${GOLDEN_CASES.length}safety tests on every change`, `${candidateModelCount(MODEL_POOL.candidates)}open models on the candidate list`]);
    // A model listed on two hosts is one model: entries are not models.
    expect(candidateModelCount(['groq:openai/gpt-oss-120b', 'cloudflare:@cf/openai/gpt-oss-120b', 'groq:qwen/qwen3.8-27b', 'cloudflare:@cf/qwen/qwen3.8-27b', 'groq:openai/gpt-oss-20b'])).toBe(3);
    expect(candidateModelCount(MODEL_POOL.candidates)).toBeLessThanOrEqual(MODEL_POOL.candidates.length);
    expect(text()).toContain('Never places a trade.');
  });

  it('prints the name of a maker it holds no logo for, in place of a picture', () => {
    render(ask());
    expect(screen.getByTitle('Claude').querySelector('img')).not.toBeNull();
    expect(screen.getByTitle('xAI').querySelector('img')).toBeNull();
    expect(screen.getByTitle('xAI').textContent).toBe('xAI');
  });

  it('marks the chat as an example and reads it out as one picture', () => {
    render(ask());
    expect(screen.getByRole('img', { name: /^An example chat\./ })).toBeTruthy();
    expect(text()).toContain('Example');
  });

  it('does not offer free models on a site that has none', () => {
    render(ask({ free: [] }));
    expect(text()).not.toContain('Free, on open models');
    expect(text()).toContain('On your own key');
  });

  it('leaves memory out of Solo and says the book stays on the device', () => {
    render(ask({ soloMode: true }));
    expect(text()).not.toContain('What you ask it to remember');
    expect(text()).toContain('Your portfolio stays on this device unless you tick Include my portfolio.');
  });
});

describe('a day with Lyra', () => {
  it('shows an account the reads, the sample pictures and the way to connect', () => {
    render(day(false, true));
    const pictures = within(screen.getByRole('list', { name: 'Sample messages on Telegram' })).getAllByRole('img');
    expect(pictures).toHaveLength(3);
    for (const picture of pictures) {
      expect(picture.getAttribute('alt')).toMatch(/sample/i);
      expect(picture.getAttribute('loading')).toBe('lazy');
      expect(picture.getAttribute('width')).toBe('504');
    }
    expect(text()).toContain('9:00am');
    expect(text()).toContain('9:00pm');
    expect(screen.getByText('Connect Telegram').getAttribute('href')).toBe('/telegram');
  });

  it('draws no read, and no picture of one, while the reads are not being sent', () => {
    render(day(false, false));
    expect(text()).not.toContain('Morning read');
    expect(text()).not.toContain('Evening read');
    expect(within(screen.getByRole('list', { name: 'Sample messages on Telegram' })).getAllByRole('img')).toHaveLength(1);
  });

  it('says plainly that Telegram is not part of Solo', () => {
    render(day(true, true));
    expect(text()).toContain('Solo cannot send alerts, so Telegram is not part of Solo.');
    expect(screen.queryByText('Connect Telegram')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Sample messages on Telegram' })).toBeNull();
    expect(screen.getByText('Open Community').getAttribute('href')).toBe('https://lyra.vivacityai.com.au');
  });
});

describe('the tools', () => {
  it('counts and names them from the menu', () => {
    render(<ToolBands briefingOn />);
    expect(text()).toContain(`${menuPages(true).length} tools`);
    for (const group of menuGroups(true)) expect(text()).toContain(group.label);
    expect(text()).toContain('Well-known investors');
  });
});

describe('you stay in charge', () => {
  it('opens each card into its words', () => {
    render(<InCharge cards={inCharge(false)} />);
    expect(screen.getAllByRole('button')).toHaveLength(5);
    fireEvent.click(screen.getByText('Code does the maths').closest('button')!);
    expect(screen.getByRole('dialog').textContent).toContain('Scores and figures come from fixed code, not from an AI.');
  });
});

describe('two ways in', () => {
  it('offers the demo and an account on the account site', () => {
    render(<TwoWaysIn soloMode={false} entry={{ href: '/auth/signup', label: 'Create account' }} researchLine="Research only. Not financial advice." />);
    expect(screen.getByText('Look around').closest('a')?.getAttribute('href')).toBe('/api/demo');
    expect(screen.getByText('Create account').closest('a')?.getAttribute('href')).toBe('/auth/signup');
    expect(text()).toContain('Saves your book');
    expect(text()).toContain('Research only. Not financial advice.');
  });

  it("uses Solo's own doors, with no account in either", () => {
    render(<TwoWaysIn soloMode entry={{ href: '/onboarding', label: 'Set up Lyra' }} researchLine="Research only. Not financial advice." />);
    expect(screen.getByText('Look around').closest('button')).toBeTruthy();
    expect(screen.getByText('Set up Lyra').closest('a')?.getAttribute('href')).toBe('/onboarding');
    expect(text()).not.toContain('Create account');
    expect(text()).not.toContain('Telegram');
  });
});
