// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';
import { WorldThemes } from '@/components/updates/WorldThemes';
import { buildWorldSnapshot, type DailyBars } from '@/lib/world/compute';
import { BOARD_INSTRUMENTS, WORLD_INSTRUMENTS } from '@/lib/world/instruments';

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://database.test');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'test-key');
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

const NOW = Date.parse('2026-11-18T03:00:00Z');
const times = Array.from({ length: 70 }, (_, i) => Date.parse('2026-09-08T12:00:00Z') / 1000 + i * 86_400);
const bars: DailyBars = { closes: times.map((_, i) => (i === times.length - 1 ? 90 : 100)), times, timezone: 'UTC', period: null };
const snapshot = (instruments: typeof WORLD_INSTRUMENTS) => buildWorldSnapshot(new Map(instruments.map((i) => [i.symbol, bars])), NOW, instruments);

describe('world board by theme', () => {
  it('says nothing is stored, and what starts it, before any theme close is recorded', () => {
    const { container } = render(<WorldThemes snapshot={snapshot(BOARD_INSTRUMENTS)} />);
    expect(screen.getByText(/Nothing is stored for the themes yet/)).toBeTruthy();
    expect(screen.getByText(/World Sessions job/)).toBeTruthy();
    expect(container.querySelectorAll('li')).toHaveLength(0);
  });

  it('promises no closes on Solo, which has no database to record them in', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    const { container } = render(<WorldThemes snapshot={snapshot(BOARD_INSTRUMENTS)} />);
    expect(container.textContent).toContain('Theme closes need an account site');
    expect(container.textContent).not.toMatch(/yet|appear|World Sessions/);
  });

  it('draws no row text under 12px', () => {
    const { container } = render(<WorldThemes snapshot={snapshot(WORLD_INSTRUMENTS)} />);
    expect(container.innerHTML).not.toMatch(/text-\[(?:\d|1[01])(?:\.\d)?px\]/);
  });

  it('never clips a long name or its fund tag on a narrow screen', () => {
    const { container } = render(<WorldThemes snapshot={snapshot(WORLD_INSTRUMENTS)} />);
    expect(container.querySelectorAll('li').length).toBeGreaterThan(0);
    expect(container.querySelector('li .truncate, li .whitespace-nowrap, li [class*="line-clamp"]')).toBeNull();
  });

  it('lists each theme with its names, their day and move', () => {
    const { container } = render(<WorldThemes snapshot={snapshot(WORLD_INSTRUMENTS)} />);
    expect(screen.getByText('Robotics')).toBeTruthy();
    // The closed line says the day its average runs to, with nothing pressed.
    expect(container.querySelector('summary')!.textContent).toMatch(/\d+ of \d+ down, to Mon 16 Nov$/);
    const row = container.querySelector('li')!;
    expect(row.textContent).toMatch(/\d{1,2} [A-Z][a-z]{2}.*-10\.0%/);
  });
});
