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
    expect(result).toMatchObject({ source: 'finnhub-profile2', unsupported: [], networkCalls: 0, writes: 0 });
    expect(result.eligible).toContain('NVDA');
    expect(result.eligible).not.toContain('BHP.AX');
  });

  it('keeps an ASX reference symbol out of the Finnhub job', () => {
    expect(dryRun(['--tickers=NVDA,BHP.AX'])).toMatchObject({
      eligible: ['NVDA'], unsupported: ['BHP.AX'], networkCalls: 0, writes: 0,
    });
    const run = spawnSync(process.execPath, [script.pathname, '--tickers=BHP.AX'], {
      encoding: 'utf8', env: { PATH: process.env.PATH },
    });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('not the authorised source');
  });
});
