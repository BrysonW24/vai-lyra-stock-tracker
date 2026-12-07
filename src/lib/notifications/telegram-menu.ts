/**
 * The one table of Telegram commands (contracts/telegram/commands.json): what each name and alias
 * means to the circle and to the account side, and which menus list it.
 */
import table from '../../../contracts/telegram/commands.json';

export interface CommandRow {
  name: string;
  description: string;
  circle?: string;
  account?: string;
  menus?: string[];
  aliases?: string[];
}

export const COMMANDS: readonly CommandRow[] = table.commands;
export type Menu = 'default' | 'member' | 'owner';

/** Each name and alias -> what that side does with it. */
export function commandMap(side: 'circle' | 'account'): ReadonlyMap<string, string> {
  return new Map(COMMANDS.flatMap((row) => (row[side] ? [row.name, ...(row.aliases ?? [])].map((name) => [name, row[side]!] as const) : [])));
}

export function menuFor(menu: Menu): Array<{ command: string; description: string }> {
  return COMMANDS.filter((row) => row.menus?.includes(menu)).map((row) => ({ command: row.name, description: row.description }));
}
