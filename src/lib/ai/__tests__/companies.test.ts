import { statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AI_COMPANIES, FREE_MODEL_HOSTS } from '@/lib/ai/companies';
import { DEFAULT_POOL, parsePool } from '@/lib/ai/free-pool';
import { SUPPORTED_PROVIDERS } from '@/lib/ai/gateway';

describe('the companies the AI screens name', () => {
  it('has a real file behind every mark, served by Lyra itself', () => {
    for (const [id, { logo }] of Object.entries(AI_COMPANIES)) {
      if (!logo) continue;
      expect(logo, id).toMatch(/^\/(landing|logos)\//);
      expect(statSync(path.join(process.cwd(), 'public', logo)).size, id).toBeGreaterThan(100);
    }
  });

  it('knows every company a reader can bring a key for', () => {
    for (const provider of SUPPORTED_PROVIDERS) expect(AI_COMPANIES[provider], provider).toBeTruthy();
  });

  it('names exactly the companies that run the free models', () => {
    expect([...new Set(parsePool(DEFAULT_POOL).map((target) => target.provider))]).toEqual(FREE_MODEL_HOSTS);
  });
});
