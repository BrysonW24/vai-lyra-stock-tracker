// @vitest-environment jsdom
/**
 * Row 597 (Solo walk V9-S007, V9-S009, V9-S015): small tap targets.
 * - The "?" beside a metric on a ticker page drew a 15px ring in padding that made 41px on the 15px
 *   root; it now holds a 44px minimum both ways.
 * - The "What does the ticker list do?" button on /models was its 13px icon alone; it is now a
 *   44px target, with the margin given back so the row does not grow.
 * - "See the app" under the subscribe form was a 17px-high inline link; it is 44px high and still
 *   sits inline beside its full stop.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MetricHelp } from '@/components/education/MetricHelp';
import { ModelLab } from '@/components/models/ModelLab';
import SubscribePage from '@/app/subscribe/page';
import { demoDashboardData } from '@/lib/demo-data';
import type { EmergingWinnerQueue } from '@/lib/emerging-winner/types';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));

afterEach(cleanup);

const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);

describe('tap targets reach 44px (row 597)', () => {
  it('the "?" beside a metric holds 44px both ways', () => {
    render(<MetricHelp moduleId="rsi" />);
    const help = screen.getByRole('button', { name: /What is/ });
    expect(classesOf(help)).toEqual(expect.arrayContaining(['min-h-11', 'min-w-11']));
  });

  it('the /models ticker-list help is a 44px target that gives its margin back', () => {
    const ew: EmergingWinnerQueue = { queue: [], generated_at: null, engine_version: 'emerging-winner-classifier-real-v1', demo: true, note: '' };
    render(<ModelLab data={demoDashboardData} ew={ew} />);
    const help = screen.getByRole('button', { name: 'What does the ticker list do?' });
    expect(classesOf(help)).toEqual(expect.arrayContaining(['min-h-11', 'min-w-11', '-m-[15.5px]', 'p-[15.5px]']));
  });

  it('"See the app" under the subscribe form is 44px high and stays inline', async () => {
    render(await SubscribePage({ searchParams: Promise.resolve({}) }));
    // By text, not role: jsdom's computed-style walk trips on this page's inline styles.
    const link = screen.getByText('See the app').closest('a') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/welcome');
    const cls = classesOf(link);
    // 17.25px line (text-xs on the 15px root) + 2 x 13.5px = 44.25px; the negative margin keeps the line.
    expect(cls).toEqual(expect.arrayContaining(['inline-block', 'py-[13.5px]', '-my-[13.5px]']));
    expect(cls.some((c) => /^(flex|inline-flex)$/.test(c))).toBe(false);
  });
});
