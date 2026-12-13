import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const run = (...args) => spawnSync(process.execPath, ['lyra-evals/run.mjs', '--label', 'free-target-test', ...args], {
  env: { ...process.env, LYRA_EVAL_CONFIRM_SPEND: '' }, encoding: 'utf8',
});

describe('the normal open-model scorecard cannot spend through an unreviewed target', () => {
  it('rejects an unreviewed model even when its provider is normally free', () => {
    const result = run('--target', 'cloudflare:@cf/example/unreviewed-model');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('not on the reviewed free-model candidate list');
    expect(result.stderr).toContain('Nothing was run.');
  });

  it('rejects a remote OpenAI-compatible endpoint without explicit spend confirmation', () => {
    const result = run('--endpoint', 'https://api.example.com/v1', '--model', 'expensive-model');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('remote endpoint needs explicit spend confirmation');
    expect(result.stderr).toContain('Nothing was run.');
  });
});
