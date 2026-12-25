import { describe, expect, it, vi } from 'vitest';
import { keptRead } from '../kept-read';

const NOW = Date.parse('2026-12-26T00:00:00Z');
const MINUTE = 60_000;
const reader = () => keptRead<string[]>({ freshMs: 10 * MINUTE, pauseMs: 1 });
const answers = (...all: Array<string[] | null>) => {
  let at = 0;
  return vi.fn(async () => {
    const answer = all[Math.min(at++, all.length - 1)];
    if (!answer) throw new Error('not answered');
    return answer;
  });
};

describe('a read that now and then is not answered', () => {
  it('asks once more by itself, and gives the second answer as new', async () => {
    const read = answers(null, ['a']);
    expect(await reader().ask(read, { now: NOW })).toEqual({ status: 'new', value: ['a'] });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('asks twice and no more, then says it failed', async () => {
    const read = answers(null);
    expect(await reader().ask(read, { now: NOW })).toEqual({ status: 'failed' });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('takes an empty list as an answer, and does not ask again', async () => {
    const read = answers([]);
    expect(await reader().ask(read, { now: NOW })).toEqual({ status: 'new', value: [] });
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('gives the last good answer marked old, and really asks again next time', async () => {
    const kept = reader();
    await kept.ask(answers(['a']), { now: NOW });
    expect(await kept.ask(answers(null), { now: NOW + 11 * MINUTE })).toEqual({ status: 'old', value: ['a'] });
    expect(await kept.ask(answers(['b']), { now: NOW + 11 * MINUTE })).toEqual({ status: 'new', value: ['b'] });
  });

  it('does not show an answer from more than a day ago', async () => {
    const kept = reader();
    await kept.ask(answers(['a']), { now: NOW });
    expect(await kept.ask(answers(null), { now: NOW + 25 * 60 * MINUTE })).toEqual({ status: 'failed' });
  });

  it('gives a good answer again while it is fresh, and shares one read between askers at the same moment', async () => {
    const kept = reader();
    const read = answers(['a']);
    await Promise.all([kept.ask(read, { now: NOW }), kept.ask(read, { now: NOW })]);
    await kept.ask(read, { now: NOW + 9 * MINUTE });
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('keeps each question apart, and never gives one the answer of another', async () => {
    const kept = reader();
    await kept.ask(answers(['a']), { now: NOW, key: 'A' });
    expect(await kept.ask(answers(null), { now: NOW, key: 'B' })).toEqual({ status: 'failed' });
  });

  it('gives an answer not worth keeping, and asks again', async () => {
    const kept = keptRead<string[]>({ freshMs: 10 * MINUTE, pauseMs: 1, keep: (list) => list.length > 0 });
    expect(await kept.ask(answers([]), { now: NOW })).toEqual({ status: 'new', value: [] });
    expect(await kept.ask(answers(['a']), { now: NOW })).toEqual({ status: 'new', value: ['a'] });
  });

  it('lets an answer not worth keeping clear the one before it, for that question only', async () => {
    const kept = keptRead<string[]>({ freshMs: 0, pauseMs: 1, keep: (list) => list.length > 0 });
    await kept.ask(answers(['a']), { now: NOW, key: 'A' });
    await kept.ask(answers(['b']), { now: NOW, key: 'B' });
    expect(await kept.ask(answers([]), { now: NOW + MINUTE, key: 'A' })).toEqual({ status: 'new', value: [] });
    expect(await kept.ask(answers(null), { now: NOW + 2 * MINUTE, key: 'A' })).toEqual({ status: 'failed' });
    expect(await kept.ask(answers(null), { now: NOW + 2 * MINUTE, key: 'B' })).toEqual({ status: 'old', value: ['b'] });
  });
});
