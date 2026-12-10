import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

interface Figure {
  id: string;
  screen: string;
  component: string;
  loader_or_api: string;
  writer: string;
  outside_source: string;
  unit_currency: string;
  max_age_and_labelled: string;
  missing_stale_failed_behaviour: string;
  status: string;
  evidence: string;
  files: string[];
}

const ROOT = path.resolve(__dirname, '..');
const register = JSON.parse(readFileSync(path.join(ROOT, 'lyra-audits/figure-register/figures.json'), 'utf8')) as { figures: Figure[] };
const figures = register.figures;
const REQUIRED: (keyof Figure)[] = [
  'id', 'screen', 'component', 'loader_or_api', 'writer', 'outside_source',
  'unit_currency', 'max_age_and_labelled', 'missing_stale_failed_behaviour', 'status', 'evidence',
];
const STATUSES = ['PROVEN', 'READ-ONLY-CHECKED', 'BROKEN'];

describe('the figure register (row 521, C9)', () => {
  it('holds the audited figures and no id twice', () => {
    expect(figures.length).toBeGreaterThanOrEqual(163);
    expect(new Set(figures.map((f) => f.id)).size).toBe(figures.length);
  });

  it.each(figures.map((f) => [f.id, f] as const))('%s: every field is filled, the status is valid and its files are on disk', (_id, figure) => {
    for (const key of REQUIRED) {
      expect(typeof figure[key] === 'string' && (figure[key] as string).trim().length > 0, `${figure.id} is missing ${key}`).toBe(true);
    }
    expect(figure.id).toMatch(/^[A-Z]-?\d{2}$/);
    expect(STATUSES, `${figure.id} status ${figure.status}`).toContain(figure.status);
    expect(figure.files.length, `${figure.id} names no file`).toBeGreaterThan(0);
    for (const file of figure.files) {
      expect(existsSync(path.join(ROOT, file)), `${figure.id} names ${file}, which is not in the repo`).toBe(true);
    }
  });
});
