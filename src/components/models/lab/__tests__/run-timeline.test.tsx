// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { RunTimeline } from '@/components/models/lab/RunTimeline';
import type { RunResult } from '@/lib/models/lab';

afterEach(cleanup);

const run = (illustrative: boolean): RunResult =>
  ({
    stages: [{ id: 'm1', label: 'Domain scores', sources: [], output: '', logs: [], state: 'queued' }],
    results: [],
    summary: { reviewed: 12, passed: 10, surfaced: 9, universeLabel: 'x', illustrative, version: 'v', marketLabel: 'US', capBandLabel: 'All caps', focusLabels: [], notes: [] },
  }) as unknown as RunResult;

const timeline = (r: RunResult, mode: 'live' | 'completed') => (
  <RunTimeline run={r} mode={mode} modelName="Emerging Winner" family="ew" caption="" runId="abcdef123456" startedAt={new Date().toISOString()} onDone={() => {}} />
);

describe('the run frame', () => {
  it('calls the bundled example set an example, finished or running', () => {
    const done = render(timeline(run(true), 'completed'));
    expect(done.container.textContent).toContain('example run complete');
    expect(done.container.textContent).not.toContain('every number below is from this run');
    done.unmount();
    const live = render(timeline(run(true), 'live'));
    expect(live.container.textContent).toContain('example run - stepping through stages already worked out');
    expect(live.container.textContent).not.toContain('investigating your universe');
  });

  it('shows the real universe size from the start, never a count up from 0', () => {
    const live = render(timeline(run(true), 'live'));
    expect(live.container.textContent).toContain('12 companies');
    expect(live.container.textContent).not.toContain('0 companies');
  });

  it('keeps "from this run" only for a run on the reader\'s own scan', () => {
    const done = render(timeline(run(false), 'completed'));
    expect(done.container.textContent).toContain('every number below is from this run');
  });

  it('names the steps with plain numbers and calls the replay a sample run', () => {
    const live = render(timeline(run(true), 'live'));
    expect(live.container.textContent).toContain('Run · sample set');
    expect(live.container.textContent).toContain('1 Domain scores');
    expect(live.container.textContent).not.toMatch(/\(M\d\)/);
    live.unmount();
    expect(render(timeline(run(false), 'completed')).container.textContent).toContain('Model execution');
  });
});
