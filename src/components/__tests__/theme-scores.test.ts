import { describe, expect, it } from 'vitest';
import { getThemes, scoreThemeCompanies } from '@/lib/world-radar';

describe('theme company scores', () => {
  // An exposure value outside the type ("indirect") painted three companies as "NaN" on /themes.
  it('is a number for every company on every theme', () => {
    const bad = getThemes().flatMap((theme) =>
      scoreThemeCompanies(theme.slug, {})
        .filter((c) => !Number.isFinite(c.score.total))
        .map((c) => `${theme.slug}:${c.symbol}`),
    );
    expect(bad).toEqual([]);
  });
});
