import { Plus, Sunrise } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { HOME_WIDGET_TILES } from '@/components/home-widget-tiles';
import { HOME_WIDGETS } from '@/lib/command-layout';

describe('every Home widget has its own tile in Customise Home', () => {
  it('has an entry for every id but telegram (which draws its channel logo), so none falls back to the plus', () => {
    const missing = Object.keys(HOME_WIDGETS).filter((id) => id !== 'telegram' && !HOME_WIDGET_TILES[id]);
    expect(missing).toEqual([]);
  });

  it('never uses the plus, which reads as an add button', () => {
    const plus = Object.entries(HOME_WIDGET_TILES).filter(([, [icon]]) => icon === Plus).map(([id]) => id);
    expect(plus).toEqual([]);
  });

  it('gives the Evening briefing the Sunrise its Home card carries', () => {
    expect(HOME_WIDGET_TILES['evening-briefing']?.[0]).toBe(Sunrise);
  });

  it('carries no tile for an id that is not a widget', () => {
    const stray = Object.keys(HOME_WIDGET_TILES).filter((id) => !(id in HOME_WIDGETS));
    expect(stray).toEqual([]);
  });
});
