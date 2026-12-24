import { describe, expect, it } from 'vitest';
import { askInput, loadAskCases, type AskCase } from '../ask-cases';
import { scoreAsk } from '../ask-score';

const CARDS = loadAskCases('card');
describe('the card questions of the trial', () => {
  it('prints what a model is given', () => {
    const at = (c: Partial<AskCase>) => askInput({ ...CARDS[0]!, ...c }).dashboard;
    console.log(at({}).split('\n').filter((l) => /WATCHLIST|^- (HRWU|QBLX|SLTP): score|MACRO/.test(l)).join('\n'));
    console.log(at({ screen: '/economy' }).split('\n').filter((l) => /^- (Inflation|Cash rate|Unemployment)|ECONOMY/.test(l)).join('\n'));
  });
  it.each(CARDS.map((c) => [c.id, c] as const))('%s: the good answer passes and each bad one fails', (_id, c) => {
    expect(scoreAsk(c, c.reference).reasons).toEqual([]);
    for (const bad of c.rejected) expect(scoreAsk(c, bad.answer).passed, bad.id).toBe(false);
  });
});
