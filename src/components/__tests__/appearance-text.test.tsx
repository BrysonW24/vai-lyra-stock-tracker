import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AppearanceSettings } from '@/components/account/AppearanceSettings';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

// The theme choice moved from /settings to Account > Appearance (account-appearance.html, 17 Dec).
// Its long default sentence became "Remembered on this device."; Light is still chosen until a reader picks Dark.
describe('Appearance text', () => {
  it('shows Light chosen by default, and says where the choice is kept', () => {
    const html = renderToStaticMarkup(<AppearanceSettings viewMode="simple" shortNav={false} />);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Light</);
    expect(html).toMatch(/aria-pressed="false"[^>]*>Dark</);
    expect(html).toContain('Remembered on this device.');
    expect(html).not.toContain('dark by nature');
  });
});
