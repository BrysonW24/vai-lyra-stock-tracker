// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
import { TickerConstellation } from '@/components/onboarding/TickerConstellation';

afterEach(cleanup);

it('keeps all example names in their sector cards in document flow', () => {
  const { container } = render(<TickerConstellation />);
  const sectors = ['Semiconductors', 'Mega-cap', 'Cloud', 'Cybersecurity', 'AI infra'];
  for (const sector of sectors) expect(screen.getByText(sector)).toBeTruthy();
  expect(container.querySelectorAll('span')).toHaveLength(15);
  expect(container.querySelectorAll('.absolute')).toHaveLength(0);
  expect(container.querySelectorAll('[style*="transform"]')).toHaveLength(0);
});
