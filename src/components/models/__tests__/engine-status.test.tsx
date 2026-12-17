// @vitest-environment jsdom
/** While the registry says the engine has never run, no model surface may call it live or in beta. */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ModelsView } from '@/components/models/ModelsView';
import { AVAILABILITY_BLURB, AVAILABILITY_LABEL, LAB_MODELS } from '@/lib/models/lab';
import { MODEL_GROUPS, ROADMAP, STAGE_LABEL } from '@/lib/models/registry';

afterEach(cleanup);

const RUNNING = /shadow-live|\bbeta\b|run end to end|logging to|runs for real/i;
const engine = MODEL_GROUPS.find((group) => group.key === 'emerging-winner')!;

describe('an engine with no stored run', () => {
  it('is staged as not switched on, part by part, each saying what kind of thing it is', () => {
    for (const entry of engine.entries) {
      expect(STAGE_LABEL[entry.stage]).toBe('Built, not switched on');
      expect(entry.family).toMatch(/^(Trained model|Rules|Stand-in):/);
    }
    expect(engine.entries.filter((e) => e.family.startsWith('Trained model')).map((e) => e.key)).toEqual(['ew-m2-classifier']);
    expect(ROADMAP.find((phase) => phase.title === 'Live research queue')!.status).not.toBe('done');
  });

  it('is never called live or beta on the Models page, closed or opened', () => {
    const { container, getAllByRole } = render(<ModelsView />);
    for (const entry of engine.entries) {
      const row = getAllByRole('button').find((button) => button.textContent?.includes(entry.name))!;
      fireEvent.click(row);
      expect(row.textContent).toContain('Built, not switched on');
    }
    expect(container.textContent).not.toMatch(RUNNING);
    expect(JSON.stringify([engine, ROADMAP])).not.toMatch(RUNNING);
  });

  it('is never called live or beta in the model lab', () => {
    for (const model of LAB_MODELS.filter((m) => m.family === 'ew')) {
      expect(AVAILABILITY_LABEL[model.availability]).toBe('Not switched on');
      expect(JSON.stringify([model, AVAILABILITY_BLURB[model.availability]])).not.toMatch(RUNNING);
    }
  });
});

describe('an engine with a stored run', () => {
  it('is called switched on, in its parts and its blurb, and the intro names the second step', () => {
    const { container, getAllByRole } = render(<ModelsView engineRan />);
    for (const entry of engine.entries) {
      const row = getAllByRole('button').find((button) => button.textContent?.includes(entry.name))!;
      expect(row.textContent).toContain('Switched on');
      expect(row.textContent).not.toContain('Built, not switched on');
    }
    expect(container.textContent).toContain('Switched on here');
    expect(container.textContent).toContain('second step on this site');
    expect(container.textContent).not.toContain('is at the first step');
  });
});
