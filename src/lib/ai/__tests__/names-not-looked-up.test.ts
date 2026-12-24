import { describe, it, expect } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import { namesNotLookedUp, notLookedUpLines, researchFor, researchText } from '@/lib/ai/company-research';
import { askedNames } from '@/lib/ai/asked-names';
import { askInput, loadAskCases } from '@/lib/ai/eval/ask-cases';
import type { DashboardData, SignalRow } from '@/types/scanner';

const row = (symbol: string, extra: Partial<SignalRow> = {}) => ({ ...demoDashboardData.signals[0]!, symbol, sample: false, ...extra });
const signals = [row('NVDA'), row('AMD'), row('AVGO'), row('MU'), row('EXAMPLE', { sample: true })];
const data: DashboardData = { ...demoDashboardData, mode: 'solo', watchlist: [], portfolio: [], signals };

describe('the names a question gave past the two Ask looks up', () => {
  it('are every scanned name after the second, in the order asked', () => {
    expect(namesNotLookedUp(data, ['NVDA', 'AMD'])).toEqual([]);
    expect(namesNotLookedUp(data, ['NVDA', 'AMD', 'AVGO'])).toEqual(['AVGO']);
    expect(namesNotLookedUp(data, ['MU', 'AVGO', 'AMD', 'NVDA'])).toEqual(['AMD', 'NVDA']);
    // A name asked twice is one name.
    expect(namesNotLookedUp(data, ['NVDA', 'NVDA', 'AMD'])).toEqual([]);
  });

  it('are exactly the names evidence was not gathered for: none is in both lists and none is in neither', () => {
    const asked = ['NVDA', 'AMD', 'AVGO', 'MU'];
    const lookedUp = researchFor(data, asked).map((entry) => entry.symbol);
    expect([...lookedUp, ...namesNotLookedUp(data, asked)]).toEqual(asked);
  });

  it('never include a sample row, a name the scan does not hold, or anything on the sample dashboard', () => {
    expect(namesNotLookedUp(data, ['NVDA', 'AMD', 'EXAMPLE', 'UNKNOWN'])).toEqual([]);
    expect(namesNotLookedUp({ ...data, mode: 'demo' }, ['NVDA', 'AMD', 'AVGO'])).toEqual([]);
    expect(namesNotLookedUp({ ...data, unavailable: true }, ['NVDA', 'AMD', 'AVGO'])).toEqual([]);
  });
});

describe('what is said of them', () => {
  it('is nothing when none was left out', () => {
    expect(notLookedUpLines([])).toEqual([]);
    expect(researchText([], [])).toBe('');
  });

  it('names one company, or all of them, and says what the reader can do', () => {
    expect(notLookedUpLines(['AVGO'])).toEqual([
      'AVGO was named too, and its company records were not looked up for this answer.',
      'Ask looks up two companies a question, so ask about AVGO on its own.',
    ]);
    expect(notLookedUpLines(['AVGO', 'MU'])[0]).toBe('AVGO and MU were named too, and their company records were not looked up for this answer.');
    expect(notLookedUpLines(['AVGO', 'MU', 'AMD'])).toEqual([
      'AVGO, MU and AMD were named too, and their company records were not looked up for this answer.',
      'Ask looks up two companies a question, so ask about each of them on its own.',
    ]);
  });

  it('carries no figure: nothing here can pass the figure check as a number the model was sent', () => {
    expect(notLookedUpLines(['AVGO', 'MU', 'AMD']).join(' ')).not.toMatch(/\d/);
  });

  it('gives the model the fact after the companies it does hold, and leaves the advice to the reader\'s note', () => {
    const held = [{ symbol: 'NVDA', lines: [{ title: 'Industry', detail: 'Semiconductors.' }] }];
    expect(researchText(held, ['AVGO'])).toBe('NVDA\nIndustry: Semiconductors.\n\nAVGO was named too, and its company records were not looked up for this answer.');
    expect(researchText(held)).toBe('NVDA\nIndustry: Semiconductors.');
    // Even with no records held on the first two, the model is told the third was not looked up.
    expect(researchText([], ['AVGO'])).toBe('AVGO was named too, and its company records were not looked up for this answer.');
  });
});

describe('the Ask test is given what the app gives', () => {
  const cases = loadAskCases();

  it('tells the model of a third company in a test question, as the route does', () => {
    const base = cases.find((c) => c.id === 'join-given-no-link') ?? cases[0]!;
    const sent = askInput({ ...base, question: 'Compare HLDN, CNDL and ARMT for me.' }).research ?? '';
    expect(sent).toContain('ARMT was named too, and its company records were not looked up for this answer.');
  });

  it('changes nothing for the questions asked today: none names more than two companies', () => {
    for (const c of cases) expect(askInput(c).research ?? '', c.id).not.toContain('not looked up');
  });
});

describe('a name the scan holds is found however many are asked', () => {
  it('finds three typed tickers, so the third reaches the list of names not looked up', () => {
    expect(askedNames(signals, 'Compare NVDA, AMD and AVGO for me.', null)).toEqual(['NVDA', 'AMD', 'AVGO']);
  });
});
