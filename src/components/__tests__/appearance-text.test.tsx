// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AppearanceSettings } from '@/components/account/AppearanceSettings';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

// The theme choice moved from /settings to Account > Appearance (account-appearance.html, 17 Dec).
// Its long default sentence became "Remembered on this device.". The server cannot read the saved theme,
// so it presses neither picture: a reader who saved Dark never sees Light pressed first (Lyra-comms, 17 Dec).
const themes = (html: string) => {
  const page = document.createElement('div');
  page.innerHTML = html;
  return [...page.querySelectorAll('[aria-label="Theme"] button')];
};

describe('Appearance text', () => {
  it('presses no theme before the saved one is read, and says where the choice is kept', () => {
    const html = renderToStaticMarkup(<AppearanceSettings viewMode="simple" shortNav={false} />);
    expect(themes(html).map((button) => [button.textContent, button.getAttribute('aria-pressed')])).toEqual([['Light', 'false'], ['Dark', 'false']]);
    expect(html).toContain('Remembered on this device.');
    expect(html).not.toContain('dark by nature');
  });

  it('gives both theme pictures half the row, so nothing moves when the saved one turns bold', () => {
    const html = renderToStaticMarkup(<AppearanceSettings viewMode="simple" shortNav={false} />);
    const [light, dark] = themes(html);
    expect(light!.parentElement!.classList.contains('grid-cols-2')).toBe(true);
    expect(light!.classList.contains('min-w-0') && dark!.classList.contains('min-w-0')).toBe(true);
  });
});
