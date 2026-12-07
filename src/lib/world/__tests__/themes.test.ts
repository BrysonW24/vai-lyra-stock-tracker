import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildWorldSnapshot, type DailyBars } from '../compute';
import { instrumentsMentioned, WORLD_INSTRUMENTS, WORLD_THEMES } from '../instruments';
import { themeFactsText, worldFactsText } from '../text';

const NOW = Date.parse('2026-11-18T03:00:00Z');
const times = Array.from({ length: 70 }, (_, i) => Date.parse('2026-09-08T12:00:00Z') / 1000 + i * 86_400);
const flatThen = (last: number): DailyBars => ({ closes: times.map((_, i) => (i === times.length - 1 ? last : 100)), times, timezone: 'UTC', period: null });
const full = buildWorldSnapshot(new Map(WORLD_INSTRUMENTS.map((i) => [i.symbol, flatThen(i.themeOnly ? 80 : 101)])), NOW);
const symbols = (text: string) => instrumentsMentioned(text).map((i) => i.symbol);

describe('world themes', () => {
  it('never contradicts what content/theme-companies.jsonl says a company belongs to', () => {
    const prefix: Record<string, string> = { agi: 'ai', semi: 'chips', rob: 'robotics', cyber: 'cybersecurity', q: 'quantum' };
    const listedAs: Record<string, string> = { '2330.TW': 'TSM', 'ASML.AS': 'ASML' };
    const rows = readFileSync('content/theme-companies.jsonl', 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as { symbol: string; nodes: string[] });
    for (const instrument of WORLD_INSTRUMENTS) {
      const row = rows.find((r) => r.symbol === (listedAs[instrument.symbol] ?? instrument.symbol));
      for (const node of row?.nodes ?? []) {
        const theme = prefix[node.split('-')[0]!];
        // GlobalFoundries is a chip foundry: the theme page files it under cybersecurity for secure
        // chip supply, and the world list deliberately does not (decided 2026-12-07).
        if (instrument.symbol === 'GFS' && theme === 'cybersecurity') continue;
        if (theme) expect(instrument.themes, `${instrument.symbol} ${node}`).toContain(theme);
      }
    }
  });

  it('uses only theme ids the contract names, and every theme-only name has one', () => {
    for (const instrument of WORLD_INSTRUMENTS) {
      for (const id of instrument.themes ?? []) expect(Object.keys(WORLD_THEMES)).toContain(id);
      if (instrument.themeOnly) expect(instrument.themes?.length, instrument.symbol).toBeGreaterThan(0);
    }
  });

  it('keeps theme-only names off the board, the pulse and worth-knowing, and counts them in their theme', () => {
    expect(full.regions.flatMap((r) => r.moves).some((m) => m.themeOnly)).toBe(false);
    expect(full.notable.some((m) => m.themeOnly)).toBe(false);
    expect(full.techPulse.worst).toEqual([]);
    const robotics = full.themes!.find((t) => t.id === 'robotics')!;
    expect(robotics.down5d).toBeGreaterThan(10);
  });

  it('gives the model one line a theme, and the names only when asked', () => {
    const facts = worldFactsText(full);
    expect(facts).toContain('- Robotics: average');
    expect(facts).not.toContain('Fanuc (Japan)');
    expect(facts.length).toBeLessThan(10_500);
    expect(themeFactsText(full, 'how are the robot makers doing?')).toContain('(Japan)');
    expect(themeFactsText(full, 'what about Fanuc?')).toContain('Fanuc (Japan)');
    expect(themeFactsText(full, 'morning!')).toBe('');
  });

  it('matches a theme-only name as a whole word, not inside another', () => {
    expect(symbols('metals were beaten and the intelligence screener')).not.toEqual(expect.arrayContaining(['META']));
    for (const symbol of ['META', 'INTC', 'ETN', '7735.T']) expect(symbols('metals were beaten, intelligence screener')).not.toContain(symbol);
    expect(symbols('How is Nvidia.')).toContain('NVDA');
  });

  it('reads a ticker that is also an everyday word only when it is written with a $', () => {
    const said = symbols('what will be on today, and the net effect of the mod and the ant on my pony?');
    for (const symbol of ['BE', 'ON', 'NET', 'MOD', 'ANT', 'PONY']) expect(said).not.toContain(symbol);
    expect(symbols('how are $ON and $net going?')).toEqual(expect.arrayContaining(['ON', 'NET']));
    expect(symbols('how are Cloudflare and Bloom Energy?')).toEqual(expect.arrayContaining(['NET', 'BE']));
  });
});
