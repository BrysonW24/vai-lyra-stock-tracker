import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { localEndpoint } from '../local-endpoint.mjs';

const set = (LYRA_LOCAL_URL, LYRA_LOCAL_MODEL = 'made-up-model') => localEndpoint({ LYRA_LOCAL_URL, LYRA_LOCAL_MODEL });

describe('the local model setting', () => {
  it('is off unless both the address and the model are given', () => {
    expect(localEndpoint({})).toHaveProperty('error');
    expect(set('http://127.0.0.1:8080/v1', '')).toHaveProperty('error');
    expect(set('')).toHaveProperty('error');
  });

  it('takes an address on this machine only', () => {
    expect(set('http://127.0.0.1:8080/v1/')).toEqual({ endpoint: 'http://127.0.0.1:8080/v1', model: 'made-up-model' });
    expect(set('http://localhost:11434/v1')).toHaveProperty('endpoint');
    for (const elsewhere of ['https://api.example.com/v1', 'http://127.0.0.1.example.com/v1', 'http://localhost@example.com/v1', 'not a url']) {
      expect(set(elsewhere)).toHaveProperty('error');
    }
  });

  it('stops the runner before anything runs when it is not set', () => {
    const env = { ...process.env, LYRA_LOCAL_URL: '', LYRA_LOCAL_MODEL: '' };
    const run = spawnSync(process.execPath, ['lyra-evals/run.mjs', '--label', 'unset', '--local', 'yes'], { env, encoding: 'utf8' });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('Nothing was run.');
  });
});
