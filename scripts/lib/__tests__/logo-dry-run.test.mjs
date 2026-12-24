import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';

const script = new URL('../../fetch-ticker-logos.mjs', import.meta.url);
const manifest = new URL('../../../src/lib/generated/ticker-logo-manifest.json', import.meta.url);

function dryRun(tickers) {
  const before = statSync(manifest, { bigint: true }).mtimeNs;
  const run = spawnSync(process.execPath, [script.pathname, '--dry-run', ...tickers], {
    encoding: 'utf8', env: { PATH: process.env.PATH },
  });
  expect(run.status).toBe(0);
  expect(statSync(manifest, { bigint: true }).mtimeNs).toBe(before);
  return JSON.parse(run.stdout);
}

describe('logo source dry run', () => {
  it('enumerates the US hand-map without a key, network call or file write', () => {
    const result = dryRun([]);
    expect(result).toMatchObject({ source: 'logo.dev', next: [], networkCalls: 0, writes: 0 });
    expect(result.lookups).toContain('NVDA');
    expect(result.lookups).not.toContain('BHP.AX');
    // A stored file that did not come from Logo.dev is one this run would replace.
    expect(result.replaces).toContain('NVDA');
  });

  it('takes an ASX name when it is asked for by name, and caps a run', () => {
    expect(dryRun(['--tickers=NVDA,BHP.AX'])).toMatchObject({ lookups: ['NVDA', 'BHP.AX'], next: [], networkCalls: 0, writes: 0 });
    expect(dryRun(['--tickers=NVDA,BHP.AX', '--limit=1'])).toMatchObject({ lookups: ['NVDA'], next: ['BHP.AX'] });
  });

  it('fetches nothing without the secret key, and refuses the publishable one', () => {
    for (const env of [{}, { LOGO_DEV_SECRET_KEY: 'pk_publishable_key' }]) {
      const run = spawnSync(process.execPath, [script.pathname, '--tickers=NVDA'], {
        encoding: 'utf8', env: { PATH: process.env.PATH, ...env },
      });
      expect(run.status).toBe(1);
      expect(run.stderr).toContain('nothing fetched');
    }
  });

  it('refuses a ticker that would walk a path', () => {
    const run = spawnSync(process.execPath, [script.pathname, '--dry-run', '--tickers=../x'], { encoding: 'utf8', env: { PATH: process.env.PATH } });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('Invalid tickers');
  });
});
