/**
 * Ask Lyra on Australia's economy: on /economy and on a figure's own page the server gives it that page's ABS and
 * RBA figures, each with its period and source. On any other page nothing is read or added. A figure that did not
 * load, and a read that failed or was slow, are said as not loaded, and the number check passes only these figures.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { economyGrounding } from '@/lib/ai/prompts/economy-facts';
import { readEconomyForAi } from '@/lib/ai/ipo-read';
import { buildGrounding } from '@/lib/ai/chat-context';
import { CHAT_ANSWER } from '@/lib/ai/prompts/chat';
import { demoDashboardData } from '@/lib/demo-data';
import { JUNE_2026, indicator } from '@/lib/economy/__tests__/fixtures';
import { readEconomy } from '@/lib/economy/read';
import type { EconomyRead } from '@/lib/economy/types';

const mocks = vi.hoisted(() => ({ economy: vi.fn() }));
vi.mock('@/lib/economy/live', () => ({ getEconomyRead: mocks.economy }));

const NOW = new Date('2026-11-18T02:00:00Z');
const READ = readEconomy(JUNE_2026);
/** Pages that get no economy figures: other screens, the economy's own guides, and an address no figure has. */
const OTHER_PAGES = ['/', '/radar', '/charts', '/economy/how-to-read', '/economy/chart-pack', '/economy/noSuchFigure', '/economy/constructor', null];

const linesFor = (screen: string | null, read: EconomyRead | null = READ) => economyGrounding(screen, read).split('\n');
const figureLines = (screen: string | null, read: EconomyRead | null = READ) => linesFor(screen, read).filter((line) => line.startsWith('- '));

function answer(screen: string, read: EconomyRead | null, text: string) {
  const input = {
    conversation: [{ role: 'user' as const, content: 'What is the latest on inflation in Australia?' }],
    actionsEnabled: false, tone: '', limits: '', card: '', deviceBook: '', history: '', docs: '',
    dashboard: buildGrounding(demoDashboardData, NOW, undefined, { screen, economyRead: read }),
  };
  return CHAT_ANSWER.check(text, input, CHAT_ANSWER.render(input)).value?.text;
}

beforeEach(() => {
  mocks.economy.mockReset();
  mocks.economy.mockResolvedValue(READ);
});
afterEach(() => vi.useRealTimers());

describe('the economy block', () => {
  it('gives every figure on /economy once, each with its period, its change and its source', () => {
    const lines = figureLines('/economy');
    expect(lines).toHaveLength(new Set([...READ.questions.flatMap((q) => q.indicators), ...READ.context].filter((i) => i.provenance === 'live').map((i) => i.id)).size);
    expect(lines).toContain('- Inflation [Inflation (headline)]: 4.3%, year to Sep 2026, up from 4.0%. Source: ABS. The RBA aims for 2 to 3%.');
    expect(lines).toContain("- Cash rate: 4.60%, Oct 2026 average, up 0.24 pts. The RBA's target averaged over the month, not today's target. Source: RBA.");
    expect(lines).toContain('- GDP per person [Output per person]: +0.7%, year to Jun qtr 2026, 0.0% in the quarter. Source: ABS.');
    for (const line of lines) expect(line).toMatch(/ 20\d\d( average)?[,.].* Source: (ABS|RBA)\./);
  });

  it('says what a figure is where its name alone would mislead, in the page\'s own words', () => {
    const lines = figureLines('/economy', { ...READ, context: [
      indicator('homeLoanRate', { value: 9.27, previous: 9.27, period: '2026-11' }),
      indicator('currentAccount', { value: -2.1, previous: -2.4, period: '2026-Q3' }),
    ] });
    // 9.27% is the advertised rate, not what most people pay.
    expect(lines).toContain('- Home loan rate: 9.27%, Nov 2026, no change. Standard variable rate. Source: RBA.');
    expect(lines.find((line) => line.startsWith('- Current account'))).toContain('. Share of GDP. Source: ');
  });

  it('gives a figure\'s own page that figure first, the one beside it and its related figures, and no others', () => {
    const lines = figureLines('/economy/gdpPerCapita');
    expect(lines[0]).toContain('GDP per person');
    // The figure beside it covers another quarter, and says which.
    expect(lines[1]).toBe('- Population growth: 1.4%, year to Mar qtr 2026, down from 1.5%. Source: ABS.');
    expect(lines.join('\n')).not.toContain('Cash rate');
    expect(linesFor('/economy/gdpPerCapita')[0]).toContain('GDP per person first');
  });

  it('says what it does not hold: why a figure moved, and what comes next', () => {
    expect(economyGrounding('/economy/cpi', READ)).toContain('Lyra holds nothing on why a figure moved');
  });

  it.each(OTHER_PAGES)('adds nothing and reads nothing on %s', async (screen) => {
    expect(economyGrounding(screen, READ)).toBe('');
    expect(buildGrounding(demoDashboardData, NOW, undefined, { screen, economyRead: READ })).not.toContain('ECONOMY FIGURES');
    expect(await readEconomyForAi(screen)).toBeUndefined();
    expect(mocks.economy).not.toHaveBeenCalled();
  });

  it('names a figure that did not load, and gives no number for it', () => {
    const read = readEconomy(JUNE_2026.map((i) => (i.id === 'cpi' ? indicator('cpi', { provenance: 'unavailable' }) : i)));
    const block = economyGrounding('/economy/cpi', read);
    expect(block).toMatch(/DID NOT LOAD: Inflation\b.*Never give a figure for these\./);
    expect(figureLines('/economy/cpi', read).join('\n')).not.toContain('Inflation (headline)');
  });

  it.each([['a failed read', null], ['an empty read', readEconomy([])]])('says so on %s, on both pages', (_, read) => {
    for (const screen of ['/economy', '/economy/cpi']) {
      const block = buildGrounding(demoDashboardData, NOW, undefined, { screen, economyRead: read });
      expect(block).toContain('the ABS and RBA figures on this page did not load just now');
      expect(block).not.toMatch(/Source: (ABS|RBA)\./);
    }
  });
});

describe('the read', () => {
  it('uses the page\'s own cached reader on both paths', async () => {
    expect(await readEconomyForAi('/economy')).toBe(READ);
    expect(await readEconomyForAi('/economy/cpi')).toBe(READ);
    expect(mocks.economy).toHaveBeenCalledWith({ charts: true });
  });

  it('gives up on a slow read, so an answer is never held up, and on a failed one', async () => {
    mocks.economy.mockRejectedValueOnce(new Error('down'));
    expect(await readEconomyForAi('/economy')).toBeNull();
    vi.useFakeTimers();
    mocks.economy.mockReturnValueOnce(new Promise(() => {}));
    const slow = readEconomyForAi('/economy');
    await vi.advanceTimersByTimeAsync(3000);
    expect(await slow).toBeNull();
  });
});

describe('the number check', () => {
  const TRUE_FIGURE = 'Inflation was 4.3% in the year to September 2026, up from 4.0%, the ABS says.';

  it('passes the page\'s figures and strips one it was not given', () => {
    expect(answer('/economy/cpi', READ, TRUE_FIGURE)).toBe(TRUE_FIGURE);
    const kept = answer('/economy/cpi', READ, `${TRUE_FIGURE} Food prices rose 9.7%.`);
    expect(kept).toContain('4.3%');
    expect(kept).not.toContain('9.7%');
  });

  it('strips the same figure on a page that holds none, and after a failed read', () => {
    expect(answer('/radar', READ, `${TRUE_FIGURE} Lyra tracks tech names.`)).not.toContain('4.3%');
    expect(answer('/economy/cpi', null, `${TRUE_FIGURE} Lyra tracks tech names.`)).not.toContain('4.3%');
  });
});
