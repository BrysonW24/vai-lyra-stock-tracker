import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BrandHeroGlass } from '@/components/BrandHeroGlass';
import { UltimateGoals } from '@/components/landing/UltimateGoals';

describe('welcome page copy is true (row 623)', () => {
  it('labels the illustrated score without a live claim', () => {
    const html = renderToStaticMarkup(<BrandHeroGlass />);
    expect(html).not.toContain('scored live');
    expect(html).toContain('Example score from five checks');
    expect(html).toContain('Recovery score');
    expect(html.toLowerCase()).not.toContain('momentum');
    expect(html).not.toContain('+6 today');
  });

  it('leads the AI card with what is free, keeps own-key as the option and the privacy line', () => {
    const html = renderToStaticMarkup(<UltimateGoals />);
    expect(html).not.toContain('keys you own');
    expect(html).toContain('free to ask');
    expect(html).toContain('Ask Lyra is free');
    expect(html).toContain('your browser holds it and sends it only with your own requests to your own deployment; it is never stored server-side.');
  });
});
