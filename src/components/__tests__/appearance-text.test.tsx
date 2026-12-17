import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AppearanceSettings } from '@/components/account/AppearanceSettings';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

// The theme choice moved from /settings to Account > Appearance (account-appearance.html, 17 Dec).
// Its long default sentence became "Remembered on this device.". The server cannot read the saved theme,
// so it presses neither chip: a reader who saved Dark never sees Light pressed first (Lyra-comms, 17 Dec).
describe('Appearance text', () => {
  it('presses no theme before the saved one is read, and says where the choice is kept', () => {
    const html = renderToStaticMarkup(<AppearanceSettings viewMode="simple" shortNav={false} />);
    expect(html).toMatch(/aria-pressed="false"[^>]*>Light</);
    expect(html).toMatch(/aria-pressed="false"[^>]*>Dark</);
    expect(html).toContain('Remembered on this device.');
    expect(html).not.toContain('dark by nature');
  });

  it('gives both theme chips one fixed width, so nothing moves when the saved one turns bold', () => {
    const html = renderToStaticMarkup(<AppearanceSettings viewMode="simple" shortNav={false} />);
    const theme = html.slice(html.indexOf('aria-label="Theme"'), html.indexOf('</div>', html.indexOf('aria-label="Theme"')));
    const chips = [...theme.matchAll(/<button[^>]*class="([^"]*)"/g)].map((m) => m[1].split(/\s+/).includes('w-24'));
    expect(chips).toEqual([true, true]);
  });
});
