// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { GoalTargetEditor } from '@/components/GoalTargetEditor';
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('keeps invalid drafts visible and only sends null from Clear', async () => {
  const post = vi.fn().mockResolvedValue({ json: async () => ({ ok: true }) });
  vi.stubGlobal('fetch', post);
  render(<GoalTargetEditor currentTarget={5000} />);
  const edit = () => fireEvent.click(screen.getByRole('button', { name: 'Edit target' }));
  edit();
  const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Goal target amount' });
  const draft = (value: string) => fireEvent.change(input, { target: { value } });
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  for (const invalid of ['', '1e2', '12.345', '-50', 'garbage']) {
    draft(invalid);
    save();
    expect(input.value).toBe(invalid);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
  }
  draft('12.34');
  save();
  await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
  expect(JSON.parse(post.mock.calls[0][1].body)).toEqual({ targetAmount: 12.34 });
  edit();
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
  await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
  expect(JSON.parse(post.mock.calls[1][1].body)).toEqual({ targetAmount: null });
});
