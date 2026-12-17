// @vitest-environment jsdom
/** /emerging-winners with no list: no run yet, a run that ranked nobody and not switched on are three different words. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { NoRun } from '@/components/emerging-winner/NoRun';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';

afterEach(cleanup);
const text = (el: HTMLElement) => (el.textContent ?? '').replace(/\s+/g, ' ');

describe('Rising names with no list', () => {
  it('says no run yet, and when runs happen', () => {
    const { container } = render(<NoRun queue={{ ...DEMO_QUEUE, empty: { reason: 'no_run' } }} />);
    expect(text(container)).toContain('No run yet');
    expect(text(container)).toContain('It runs on weekday nights.');
    expect(text(container)).not.toMatch(/switched on|each night/);
  });

  it('says the latest run ranked nobody, dated by the run', () => {
    const { container } = render(<NoRun queue={{ ...DEMO_QUEUE, empty: { reason: 'no_rows', runAt: '2026-12-16T11:00:00Z', version: 'v' } }} />);
    expect(text(container)).toContain('The latest run ranked nobody');
    expect(text(container)).toMatch(/The model's run of 16 Dec 2026.{1,6}10:00.pm Sydney logged no names\./);
    expect(text(container)).not.toMatch(/switched on/);
  });

  it('keeps "not switched on" for a site with no model data at all', () => {
    const { container } = render(<NoRun queue={DEMO_QUEUE} />);
    expect(text(container)).toContain('The Emerging Winner model is not switched on for this site.');
  });
});
