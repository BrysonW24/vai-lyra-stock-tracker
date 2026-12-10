// @vitest-environment jsdom
/** The signed-in default entry price is the live AMD close, not a frozen 174.22 (audit v3 D36). */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SimulationLab } from '@/components/simulation/SimulationLab';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));

beforeEach(installMemoryStorage);
afterEach(cleanup);

describe('SimulationLab default entry price', () => {
  it('starts from the live AMD close', () => {
    render(<SimulationLab portfolio={[]} signals={[{ symbol: 'AMD', close: 437.85 }] as never} />);
    expect((screen.getByLabelText('Entry price (USD)') as HTMLInputElement).value).toBe('437.85');
  });

  it('leaves the entry blank, not a stale 174.22, when AMD has no signal', () => {
    render(<SimulationLab portfolio={[]} signals={[]} />);
    const value = (screen.getByLabelText('Entry price (USD)') as HTMLInputElement).value;
    expect(value).not.toBe('174.22');
    expect(Number(value)).toBe(0);
  });
});
