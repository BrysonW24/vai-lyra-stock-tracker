// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(cleanup);

describe('watch rule form width', () => {
  // The two threshold fields share a row in a 360px column. An input keeps its built-in width
  // unless told otherwise, which pushed "Signal score" past the edge of the screen at 1280.
  it.each(['targetPrice', 'targetSignalScore'])('%s can shrink to its column', (name) => {
    const { container } = render(<AddWatchRuleForm />);
    const classes = container.querySelector(`input[name="${name}"]`)!.classList;
    expect(classes.contains('w-full')).toBe(true);
    expect(classes.contains('min-w-0')).toBe(true);
  });
});
