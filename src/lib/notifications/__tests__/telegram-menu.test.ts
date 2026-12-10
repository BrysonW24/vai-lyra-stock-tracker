import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseCircleMessage } from '@/lib/circle/commands';
import { parseMessage } from '../telegram-commands';
import { COMMANDS, menuFor } from '../telegram-menu';

describe('the one Telegram command table', () => {
  it('names each command and alias once, in shapes Telegram accepts', () => {
    const names = COMMANDS.flatMap((row) => [row.name, ...(row.aliases ?? [])]);
    expect(new Set(names).size).toBe(names.length);
    for (const row of COMMANDS) {
      expect(row.name).toMatch(/^[a-z0-9_]{1,32}$/);
      expect(row.description.length).toBeGreaterThanOrEqual(3);
      expect(row.description.length).toBeLessThanOrEqual(256);
    }
  });

  it('shows owner tools only to owners', () => {
    const owner = menuFor('owner').map((row) => row.command);
    for (const menu of ['default', 'member'] as const) {
      for (const tool of ['members', 'feedbacks', 'requests', 'invite', 'announce']) {
        expect(menuFor(menu).map((row) => row.command)).not.toContain(tool);
        expect(owner).toContain(tool);
      }
    }
  });

  it('offers in each menu only what that side answers', () => {
    for (const { command } of menuFor('default')) expect(parseMessage(`/${command}`)).toMatchObject({ kind: 'command', command: expect.not.stringMatching(/^unknown$/) });
    for (const { command } of menuFor('owner')) expect(parseCircleMessage(`/${command}`).kind).not.toBe('unknown');
  });

  it('keeps the account commands the circle never answered', () => {
    for (const name of ['status', 'mute', 'killswitch', 'portfolio']) expect(parseCircleMessage(`/${name}`).kind).toBe('unknown');
    expect(parseCircleMessage('/today')).toEqual({ kind: 'read' });
    expect(parseMessage('/book')).toMatchObject({ command: 'portfolio' });
  });

  afterEach(() => vi.unstubAllEnvs());

  it('lists /checkin only while the check-in is switched on', () => {
    for (const menu of ['member', 'owner'] as const) {
      vi.stubEnv('CHECK_IN_ENABLED', '');
      expect(menuFor(menu).map((row) => row.command)).not.toContain('checkin');
      vi.stubEnv('CHECK_IN_ENABLED', '1');
      expect(menuFor(menu).map((row) => row.command)).toContain('checkin');
    }
  });
});
