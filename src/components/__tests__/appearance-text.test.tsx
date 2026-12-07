import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SettingsPanel } from '@/components/SettingsPanel';
import { demoDashboardData } from '@/lib/demo-data';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

describe('Settings appearance text', () => {
  it('names light as the default and dark as the choice', () => {
    const html = renderToStaticMarkup(<SettingsPanel data={demoDashboardData} />);
    expect(html).toContain('Light is the default and dark is a choice.');
    expect(html).not.toContain('dark by nature');
  });
});
