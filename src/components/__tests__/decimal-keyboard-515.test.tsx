// @vitest-environment jsdom
/** Row 515 (C1): numeric fields request a keyboard suited to the values they accept. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

import { AddHoldingForm } from '@/components/portfolio/AddHoldingForm';
import { GoalTargetEditor } from '@/components/GoalTargetEditor';
import { SimulationLab } from '@/components/simulation/SimulationLab';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

beforeEach(() => {
  installMemoryStorage();
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

function numberBoxes(container: HTMLElement): HTMLInputElement[] {
  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="number"]'));
}

describe('decimal keyboard on number boxes', () => {
  it('add-holding form', () => {
    const { container } = render(<AddHoldingForm />);
    const boxes = numberBoxes(container);
    expect(boxes.length).toBeGreaterThan(1);
    for (const box of boxes) expect(box.getAttribute('inputmode')).toBe('decimal');
  });

  it('goal target editor', () => {
    const { container } = render(<GoalTargetEditor currentTarget={null} />);
    fireEvent.click(screen.getByRole('button', { name: /set your target/i }));
    const boxes = numberBoxes(container);
    expect(boxes).toHaveLength(1);
    expect(boxes[0].getAttribute('inputmode')).toBe('decimal');
  });

  it('simulation lab', () => {
    render(<SimulationLab portfolio={[]} signals={[]} />);
    for (const label of [
      'Available cash', 'Trade amount (USD)', 'Entry price (USD)', 'Stop loss (%)',
      'Target profit (%)', 'Bull move (%)', 'Bear move (%)', 'Monthly target (%)',
      'Assumed win rate (%)',
    ]) {
      expect(screen.getByLabelText(label).getAttribute('inputmode')).toBe('decimal');
    }
    for (const label of ['Holding period (days)', 'Number of months']) {
      expect(screen.getByLabelText(label).getAttribute('inputmode')).toBe('numeric');
    }
  });
});
