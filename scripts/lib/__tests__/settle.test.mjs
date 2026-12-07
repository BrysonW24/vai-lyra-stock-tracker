import { describe, expect, it } from 'vitest';
import { settle } from '../settle.mjs';

/** A clock that only moves when the code under test sleeps. */
function fakeTime() {
  let at = 0;
  return { now: () => at, sleep: async (ms) => { at += ms; }, elapsed: () => at };
}

describe('settle', () => {
  it('passes once the new build is answering, after the old one did first', async () => {
    const time = fakeTime();
    const answers = [['version is 0.1.0, expected 0.2.0'], ['version is 0.1.0, expected 0.2.0'], []];
    expect(await settle(async () => answers.shift(), time)).toEqual([]);
    expect(time.elapsed()).toBe(12_000);
  });

  it('still fails, with the last answer, when it never comes right', async () => {
    const time = fakeTime();
    expect(await settle(async () => ['version is 0.1.0, expected 0.2.0'], time)).toEqual(['version is 0.1.0, expected 0.2.0']);
    expect(time.elapsed()).toBe(90_000);
  });

  it('treats a request that throws as a problem to retry, not a crash', async () => {
    const time = fakeTime();
    const problems = await settle(async () => { throw new Error('connect refused'); }, time);
    expect(problems).toEqual(['did not answer: connect refused']);
  });
});
