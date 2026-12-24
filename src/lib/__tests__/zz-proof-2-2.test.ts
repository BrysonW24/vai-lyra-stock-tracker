import { expect, it } from 'vitest';

it('fails on the first attempt only, to prove a rerun of one part can turn frontend green', () => {
  expect(process.env.GITHUB_RUN_ATTEMPT).not.toBe('1');
});
