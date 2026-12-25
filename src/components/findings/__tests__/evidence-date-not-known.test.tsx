// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { InvestigationDrawerStack } from '@/components/findings/InvestigationDrawerStack';
import { findingFromEvent } from '@/lib/findings/from-events';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
afterEach(cleanup);

const finding = findingFromEvent({ id: 'evt-1', type: 'signal_alert', title: 'EXA setup firming', body: 'Volume confirming.', symbol: 'EXA', created_at: null });
const show = (stack: Parameters<typeof InvestigationDrawerStack>[0]['stack']) =>
  render(<InvestigationDrawerStack finding={finding} stack={stack} onPush={() => {}} onBack={() => {}} onClose={() => {}} />);

it('says the date is not known on the finding and on its evidence, never an empty or invalid day', () => {
  const { container } = show([{ type: 'finding', id: finding.id }]);
  expect(container.textContent).toContain('Lyra scanner · Date not known');
  expect(container.textContent).not.toMatch(/Found Date|Invalid Date/);
  cleanup();
  show([{ type: 'finding', id: finding.id }, { type: 'evidence', id: finding.evidence[0]!.id, title: 'Lyra scanner' }]);
  expect(screen.getByText('Date', { selector: 'dt' }).nextElementSibling?.textContent).toBe('Date not known');
  expect(screen.getByText('Freshness').nextElementSibling?.textContent).toBe('date not known');
});

it("calls the day Lyra wrote its note written, since that is the only day stored", () => {
  const dated = findingFromEvent({ id: 'evt-2', type: 'signal_alert', title: 'EXA setup firming', body: 'Volume confirming.', symbol: 'EXA', created_at: '2026-12-10T02:00:00Z' });
  const open = (stack: Parameters<typeof InvestigationDrawerStack>[0]['stack']) =>
    render(<InvestigationDrawerStack finding={dated} stack={stack} onPush={() => {}} onBack={() => {}} onClose={() => {}} />);
  expect(open([{ type: 'finding', id: dated.id }]).container.textContent).toContain('Lyra scanner · written 10 Dec');
  cleanup();
  open([{ type: 'finding', id: dated.id }, { type: 'evidence', id: dated.evidence[0]!.id, title: 'Lyra scanner' }]);
  expect(screen.getByText('Written', { selector: 'dt' }).nextElementSibling?.textContent).toBe('2026-12-10');
  expect(screen.queryByText('Date', { selector: 'dt' })).toBeNull();
});
