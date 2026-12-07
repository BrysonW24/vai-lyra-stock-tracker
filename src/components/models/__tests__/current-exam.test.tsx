// @vitest-environment jsdom
/** The figures quoted in words must be the current exam's - the one the evidence file holds. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import evidence from '@/lib/generated/model-evidence.json';
import { MODEL_GROUPS } from '@/lib/models/registry';
import { TrainedOnPanel } from '@/components/emerging-winner/EmergingWinnerView';

afterEach(cleanup);

const champion = evidence.verdict.find((v) => v.model === 'champion' && v.split === 'holdout')!;
const model2 = MODEL_GROUPS.flatMap((g) => g.entries).find((e) => e.key === 'ew-m2-classifier')!;

describe('the exam quoted for Model 2', () => {
  it('matches the evidence file and carries its three caveats', () => {
    const text = JSON.stringify(model2);
    expect(text).toContain(`${champion.lift.toFixed(2)}x`);
    expect(text).toContain(`${champion.ci90[0].toFixed(2)} to ${champion.ci90[1].toFixed(2)}`);
    for (const caveat of ['calibration error 0.084', 'volatility alone scores 1.40x', 'delisted companies', '2.13x was refused']) {
      expect(text).toContain(caveat);
    }
    expect(text).not.toMatch(/1\.72|0\.042/);
  });

  it('is the one the Emerging Winners explainer gives', () => {
    const { container } = render(<TrainedOnPanel demo />);
    fireEvent.click(screen.getByRole('button', { name: /What is this model trained on/ }));
    expect(container.textContent).toContain(`${champion.lift.toFixed(2)}x lift`);
    expect(container.textContent).toContain('volatility alone scores 1.40x');
    expect(container.textContent).toContain('leaves out delisted companies');
    expect(container.textContent).toContain('2.13x was refused');
    expect(container.textContent).not.toMatch(/1\.72|0\.042/);
  });
});
