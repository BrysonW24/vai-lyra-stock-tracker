// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { TelegramSetup } from '../TelegramSetup';

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

function open(hash = '', solo = false, bot: string | null = 'lyra_test_bot') {
  window.history.replaceState(null, '', '/telegram' + hash);
  render(<TelegramSetup bot={bot} solo={solo} />);
}

it('has an install path for each phone and a plain bot link without any invitation', () => {
  open();
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
  for (const [name, url] of [['iPhone', 'https://telegram.org/dl/ios'], ['Android', 'https://telegram.org/dl/android'], ['Open Telegram', 'https://t.me/lyra_test_bot']] as const) {
    expect(screen.getByRole('link', { name }).getAttribute('href')).toBe(url);
  }
});

it('passes a bounded guest ticket only to Telegram, with no web query or referrer', () => {
  const token = 'g1_' + (Math.floor(Date.now() / 1000) + 600) + '_' + 'b'.repeat(32);
  open('#join=' + token);
  expect(screen.getAllByRole('listitem')).toHaveLength(4);
  const link = screen.getByRole('link', { name: 'Join in Telegram' });
  expect(link.getAttribute('href')).toBe('https://t.me/lyra_test_bot?start=c' + token);
  expect(link.getAttribute('rel')).toContain('noreferrer');
  expect(screen.getAllByRole('link').filter((a) => a.getAttribute('href')?.includes(token))).toEqual([link]);
  expect(document.body.textContent).not.toContain(token);
});

it.each(['#join=', '#join=owrong', '#join=pwrong', '#join=g1_1000000000_' + 'a'.repeat(32), '#join=https://example.test'])('never opens a broken or expired invite %s', (hash) => {
  open(hash);
  expect(screen.getByRole('alert').textContent).toContain('incomplete or expired');
  expect(screen.getAllByRole('link').some((a) => a.getAttribute('href')?.includes('t.me/'))).toBe(false);
});

it.each([false, true])('requires an account for alerts, even from Solo (%s)', (solo) => {
  open('#alerts', solo);
  expect(screen.getAllByRole('listitem')).toHaveLength(4);
  expect(screen.getByRole('link', { name: 'Open Notifications' }).getAttribute('href')).toBe((solo ? 'https://lyra.vivacityai.com.au' : '') + '/account/notifications');
  expect(screen.getByText('Yes, connect this chat')).toBeTruthy();
});

it('explains unavailability without inventing a bot name', () => {
  open('', false, null);
  expect(screen.getByRole('alert').textContent).toContain('temporarily unavailable');
  expect(screen.queryByRole('link', { name: 'Open Telegram' })).toBeNull();
});
