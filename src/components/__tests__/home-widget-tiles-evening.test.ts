import { Sunrise, Plus } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { HOME_WIDGET_TILES } from '@/components/home-widget-tiles';

describe('the Evening briefing row in Customise Home', () => {
  it('has the Sunrise tile the Home card carries, never the plus that reads as an add button', () => {
    const [icon] = HOME_WIDGET_TILES['evening-briefing'] ?? [Plus];
    expect(icon).toBe(Sunrise);
    expect(icon).not.toBe(Plus);
  });
});
