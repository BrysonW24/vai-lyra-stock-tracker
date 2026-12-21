// @vitest-environment jsdom
/**
 * Board rows 463 and 528. Every coloured tag a reader meets on the calendar and the radar holds 4.5 to 1 on
 * its own fill, in both themes, on each surface it can sit on. The colours are worked out from the
 * classes the rendered element carries and the two stylesheets that give those classes a colour.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModelsAnimation } from '@/components/activation/ModelsAnimation';
import { CalendarEventDrawer } from '@/components/calendar/CalendarEventDrawer';
import { CalendarView } from '@/components/calendar/CalendarView';
import { EducationCarousel } from '@/components/education/EducationCarousel';
import { TopicView } from '@/components/education/EducationHub';
import { getModule } from '@/lib/education';
import { LearningPath } from '@/components/education/LearningPath';
import { PanelCarousel, type CarouselSlide } from '@/components/PanelCarousel';
import { StatusBadge } from '@/components/StatusBadge';
import { WhatsNewClient } from '@/components/WhatsNewClient';
import type { CalendarEvent } from '@/lib/calendar';
import { toneClass } from '@/lib/format';
import type { SignalRow, SignalStatus } from '@/types/scanner';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

let query = '';
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(query),
  // EducationHub opens a help tip's topic through the router (#488).
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));
// The What's New page is rendered for its own header only: its three feeds load from the network.
vi.mock('@/components/ProductUpdatesTimeline', () => ({ ProductUpdatesTimeline: () => null }));
vi.mock('@/components/community/IdeasBoard', () => ({ IdeasBoard: () => null }));
vi.mock('@/components/community/ScoutFeed', () => ({ ScoutFeed: () => null }));
vi.mock('@/components/community/ScoutProposals', () => ({ ScoutProposals: () => null }));

// The tour slides ask whether the reader wants less motion.
Object.defineProperty(window, 'matchMedia', {
  value: (media: string) => ({ matches: false, media, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }),
  configurable: true,
});

beforeEach(installMemoryStorage);
afterEach(() => {
  cleanup();
  query = '';
});

type Theme = 'dark' | 'light';
type Rgb = number[];

const styles = path.resolve(__dirname, '../..');
const tokensCss = readFileSync(path.join(styles, 'styles/lyra-tokens.css'), 'utf8');
const globalsCss = readFileSync(path.join(styles, 'app/globals.css'), 'utf8');
const lightAt = tokensCss.indexOf(":root[data-theme='light'] {");
const tokenBlock: Record<Theme, string> = { dark: tokensCss.slice(0, lightAt), light: tokensCss.slice(lightAt) };

const token = (name: string, theme: Theme): Rgb => {
  const found = tokenBlock[theme].match(new RegExp(`--lyra-${name}-rgb: (\\d+) (\\d+) (\\d+)`));
  if (!found) throw new Error(`no ${theme} token for ${name}`);
  return found.slice(1).map(Number);
};
const mix = (top: Rgb, under: Rgb, alpha: number): Rgb => top.map((v, i) => v * alpha + under[i] * (1 - alpha));
const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** What the light theme sets for a class that globals.css names: class -> property -> value. */
const lightRules = new Map<string, Record<string, string>>();
for (const [, selectors, body] of globalsCss.matchAll(/((?::root\[data-theme='light'\] \.[^\s,{]+,?\s*)+)\{([^}]*)\}/g)) {
  for (const selector of selectors.split(',')) {
    // `.hover\:bg-...:hover` is filed under the class a tag carries, `hover:bg-...`.
    const name = selector.trim().split(' .')[1]?.replace(/\\/g, '').replace(/:hover$/, '');
    if (!name) continue;
    const rule = lightRules.get(name) ?? {};
    // A later declaration of the same property wins, as it does in a browser.
    for (const [, prop, value] of body.matchAll(/([a-z-]+):\s*([^;]+);/g)) rule[prop] = value.trim();
    lightRules.set(name, rule);
  }
}

const hexRgb = (hex: string): Rgb => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));

interface Paint {
  rgb: Rgb;
  alpha: number;
}

const paintOfValue = (value: string, theme: Theme): Paint => {
  const mixed = value.match(/^color-mix\(in srgb, rgb\(var\(--lyra-([a-z0-9-]+)-rgb\)\) (\d+)%, rgb\(var\(--lyra-([a-z0-9-]+)-rgb\)\)\)$/);
  if (mixed) return { rgb: mix(token(mixed[1], theme), token(mixed[3], theme), Number(mixed[2]) / 100), alpha: 1 };
  const plain = value.match(/^rgb\(var\(--lyra-([a-z0-9-]+)-rgb\) \/ ([\d.]+)\)$/);
  if (plain) return { rgb: token(plain[1], theme), alpha: Number(plain[2]) };
  throw new Error(`cannot read the colour "${value}"`);
};

/** The paint one class gives: a literal such as text-[#ff6b6b], or a token such as bg-negative/10. */
const paintOfClass = (cls: string, kind: 'text' | 'bg', theme: Theme): Paint => {
  const prop = kind === 'text' ? 'color' : 'background-color';
  const themed = theme === 'light' ? lightRules.get(cls)?.[prop] : undefined;
  if (themed) return paintOfValue(themed, theme);
  const bare = cls.replace(/^hover:/, '');
  const literal = bare.match(/^(?:text|bg)-\[#([0-9a-f]{6})\]$/i);
  if (literal) return { rgb: hexRgb(literal[1]), alpha: 1 };
  const [name, alpha] = bare.replace(/^(text|bg)-/, '').split('/');
  return { rgb: token(name, theme), alpha: alpha ? Number(alpha) / 100 : 1 };
};

const SIZES = /^text-(xs|sm|base|lg|xl|\[\d+px\])$/;

/**
 * The lowest ratio of an element's text against its own fill, over each surface it can sit on.
 * Under the pointer the fill is the tag's `hover:bg-` class, where it has one.
 */
function worstRatio(el: Element, theme: Theme, state: 'rest' | 'hover' = 'rest'): number {
  const classes = (el.getAttribute('class') ?? '').split(/\s+/);
  const textClass = classes.find((c) => STATUS_TEXT.test(c)) ?? classes.find((c) => c.startsWith('text-') && !SIZES.test(c));
  const restFill = classes.find((c) => c.startsWith('bg-') && !c.startsWith('bg-gradient'));
  const bgClass = state === 'hover' ? (classes.find((c) => c.startsWith('hover:bg-')) ?? restFill) : restFill;
  if (!textClass) throw new Error(`no text colour on "${el.className}"`);
  const text = paintOfClass(textClass, 'text', theme);
  return Math.min(
    ...['panel', 'panel-deep', 'well'].map((surface) => {
      const under = token(surface, theme);
      const fill = bgClass ? paintOfClass(bgClass, 'bg', theme) : { rgb: under, alpha: 1 };
      const painted = mix(fill.rgb, under, fill.alpha);
      // A faded label (text-accent/55) is its colour mixed into the fill behind it.
      return contrast(mix(text.rgb, painted, text.alpha), painted);
    }),
  );
}

/** A tag whose words are dimmed with an opacity class reads fainter than its colour says. */
const dimmed = (el: Element) => [el, ...el.querySelectorAll('*')].some((n) => /(^|\s)opacity-\d/.test(n.getAttribute('class') ?? ''));

const TODAY = '2026-12-10';
const events: CalendarEvent[] = [
  { id: 'e1', date: '2026-12-12', type: 'earnings', ticker: 'NVDA', title: 'NVDA earnings', importance: 'high' },
  { id: 'e2', date: '2026-12-13', type: 'earnings', ticker: 'MSFT', title: 'MSFT investor update', importance: 'medium' },
  { id: 'e3', date: '2026-12-14', type: 'macro', ticker: null, title: 'Housing starts', importance: 'low' },
];
const signals = [
  { symbol: 'NVDA', status: 'strong_setup' },
  { symbol: 'MSFT', status: 'watchlist_setup' },
] as SignalRow[];

const THEMES: Theme[] = ['dark', 'light'];

describe('calendar tags', () => {
  it.each(THEMES)('an event\'s importance reads at 4.5 to 1 or better in %s', (theme) => {
    // Importance is said in the opened event, one tap deeper: no row carries a tag for it.
    for (const [index, word] of (['High', 'Medium', 'Low'] as const).entries()) {
      render(<CalendarEventDrawer event={events[index]!} signals={signals} source="live" todayIso={TODAY} onClose={() => {}} />);
      const said = screen.getByText(word);
      // The word takes its colour from the opened row it sits in.
      expect(worstRatio(said.closest('[class*="text-ink"]')!, theme), `${word} in ${theme}`).toBeGreaterThanOrEqual(4.5);
      expect(dimmed(said), `${word} is dimmed`).toBe(false);
      cleanup();
    }
  });

  it.each(THEMES)('the "NVDA in 2d" alert chip reads at 4.5 to 1 or better in %s', (theme) => {
    render(<CalendarView signals={signals} events={events} source="live" todayIso={TODAY} />);
    const chip = screen.getAllByText('in 2d').map((n) => n.parentElement!).find((n) => n.textContent === 'NVDAin 2d')!;
    expect(chip).toBeTruthy();
    expect(worstRatio(chip, theme)).toBeGreaterThanOrEqual(4.5);
    expect(dimmed(chip)).toBe(false);
  });
});

describe('signal status chips', () => {
  const statuses: SignalStatus[] = ['strong_setup', 'watchlist_setup', 'no_signal', 'weakening', 'invalidated', 'overextended'];
  it.each(THEMES.flatMap((theme) => statuses.map((status) => [status, theme] as const)))('%s reads at 4.5 to 1 or better in %s', (status, theme) => {
    const { container } = render(<StatusBadge status={status} />);
    expect(worstRatio(container.firstElementChild!, theme)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('gain and loss figures', () => {
  it.each(THEMES.flatMap((theme) => [-20, 37].map((value) => [value, theme] as const)))('%d reads at 4.5 to 1 or better in %s', (value, theme) => {
    const { container } = render(<span className={toneClass(value)}>{value}</span>);
    expect(worstRatio(container.firstElementChild!, theme)).toBeGreaterThanOrEqual(4.5);
  });
});

/** Every literal fill a tag carries: at rest, under the pointer, or as a gradient stop. */
const LITERAL_FILL = /^(?:hover:)?(?:bg|from|via|to)-\[#([0-9a-f]{6})\]$/i;
const STATUS_TEXT = /^text-(?:accent|negative|positive|\[#(?:f3a33a|f8c46b|ff6b6b|43d18b)\])$/i;
const classList = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
const everyTag = (root: Element) => [root, ...root.querySelectorAll('*')];
/** A fill matters to a reader when words or an icon sit on it. A bare dot or track does not. */
const holdsWordsOrIcon = (el: Element) => (el.textContent ?? '').trim() !== '' || el.querySelector('svg') !== null || el.tagName === 'svg';

/** Dark literal fills on the rendered tree that the light theme gives no value, so they stay dark. */
function darkFillsLeftDarkInLight(root: Element): string[] {
  const left = new Set<string>();
  for (const el of everyTag(root)) {
    if (!holdsWordsOrIcon(el)) continue;
    const classes = classList(el);
    // White words on a dark fill are meant to stay as they are in both themes.
    if (classes.includes('text-white')) continue;
    for (const cls of classes) {
      const fill = cls.match(LITERAL_FILL);
      if (fill && luminance(hexRgb(fill[1])) < 0.05 && !lightRules.has(cls)) left.add(cls);
    }
  }
  return [...left];
}

/** Tags that carry both a literal fill and red, amber or green words: the pairs that went wrong. */
const statusWordsOnLiteralFills = (root: Element) =>
  everyTag(root).filter((el) => {
    const classes = classList(el);
    return classes.some((c) => STATUS_TEXT.test(c)) && classes.some((c) => /^(?:hover:)?bg-\[#[0-9a-f]{6}\]$/i.test(c));
  });

const SCREENS: Array<[string, () => ReactNode]> = [
  ['the Learn the basics walkthrough', () => <EducationCarousel />],
  ['the learning path', () => <LearningPath />],
  // The candle topic's own page, where the candle visuals draw (learn-topic.html).
  ['the Academy on the candle lesson', () => <TopicView module={getModule('candle-closes')!} example={null} />],
  ["the What's New header", () => <WhatsNewClient />],
];

describe('fixed dark fills', () => {
  it.each(SCREENS)('%s paints no dark fill that stays dark in light', (name, screenOf) => {
    const { container } = render(<>{screenOf()}</>);
    expect(darkFillsLeftDarkInLight(container), name).toEqual([]);
  });

  it.each(THEMES.flatMap((theme) => SCREENS.map(([name, screenOf]) => [name, theme, screenOf] as const)))(
    'red, amber and green words on a fill in %s read at 4.5 to 1 or better in %s',
    (name, theme, screenOf) => {
      const { container } = render(<>{screenOf()}</>);
      for (const tag of statusWordsOnLiteralFills(container)) {
        const label = `"${(tag.textContent ?? '').trim().slice(0, 40)}" on ${name} in ${theme}`;
        expect(worstRatio(tag, theme), label).toBeGreaterThanOrEqual(4.5);
        expect(worstRatio(tag, theme, 'hover'), `${label}, under the pointer`).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it.each(THEMES)('Next on the walkthrough reads at 4.5 to 1 or better in %s, at rest and under the pointer', (theme) => {
    render(<EducationCarousel />);
    const next = screen.getByRole('button', { name: /^Next/ });
    expect(worstRatio(next, theme)).toBeGreaterThanOrEqual(4.5);
    expect(worstRatio(next, theme, 'hover')).toBeGreaterThanOrEqual(4.5);
  });
});

describe('home panel tabs', () => {
  const slides: CarouselSlide[] = (['blue', 'amber', 'green', 'violet'] as const).map((color) => ({
    key: color,
    label: `${color} tab`,
    color,
    node: <p>{color}</p>,
  }));

  it.each(THEMES)('every tab label, selected or not, reads at 4.5 to 1 or better in %s', (theme) => {
    render(<PanelCarousel slides={slides} />);
    for (const slide of slides) {
      const tab = screen.getByRole('button', { name: slide.label });
      expect(worstRatio(tab, theme), `${slide.label} in ${theme}`).toBeGreaterThanOrEqual(4.5);
      // A faded label (text-accent/55) is how the unselected tabs fell to 2.3 to 1.
      expect(classList(tab).filter((c) => /^text-[a-z-]+\/\d+$/.test(c))).toEqual([]);
    }
  });
});

describe('tour labels', () => {
  it.each(THEMES)('"Beta" on the research queue slide reads at 4.5 to 1 or better in %s', (theme) => {
    render(<ModelsAnimation />);
    expect(worstRatio(screen.getByText('Beta'), theme)).toBeGreaterThanOrEqual(4.5);
  });
});
