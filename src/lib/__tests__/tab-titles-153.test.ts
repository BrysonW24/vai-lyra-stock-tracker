/** Audit V4-153 (row 464): one tab-title pattern, "<Page> · Lyra", for Home and Set up too. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { metadata as onboarding } from '@/app/onboarding/layout';

describe('tab titles', () => {
  it('Set up is named', () => {
    expect(onboarding.title).toBe('Set up');
  });

  it('Home is called Home, not Command', () => {
    const page = readFileSync(join(process.cwd(), 'src/app/page.tsx'), 'utf8');
    expect(page).toMatch(/export const metadata = \{ title: 'Home' \};/);
  });

  it('Solo has one chip in the top bar: the amber SOLO chip is gone', () => {
    const shell = readFileSync(join(process.cwd(), 'src/components/AppShellClient.tsx'), 'utf8');
    expect(shell).not.toMatch(/'SOLO'/);
    expect(shell).toMatch(/data\.generatedFrom === 'demo' && soloMode \? null/);
  });
});
