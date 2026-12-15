/**
 * The one table of Telegram commands (contracts/telegram/commands.json): what each name and alias
 * means to the circle and to the account side, and which menus list it.
 */
import table from '../../../contracts/telegram/commands.json';
import { checkInOn } from '@/lib/preferences/check-in';

/** Match whole discovery questions only. Research, trades and questions about this screen stay with their own handlers. */
export function asksForGuide(input: string): 'telegram' | 'lyra' | null {
  if (typeof input !== 'string' || input.length > 160) return null;
  const q = input.toLowerCase().trim().replace(/’/g, "'").replace(/[.?!]+$/, '').replace(/\s+/g, ' ');
  if (/^\/(?:help|commands|features|menu)$/.test(q)) return 'telegram';
  if (/^(?:(?:show|list)(?: me)? )?(?:(?:the|all|your|all the|lyra|my) )?(?:telegram |bot |slash )?commands(?: (?:on|for|in) telegram)?$/.test(q)) return 'telegram';
  if (/^(?:what (?:slash |telegram |bot )?commands (?:are (?:there|available)|can i use|do you have|does lyra have)|how (?:does telegram work|do i use (?:lyra on )?telegram))(?: (?:in|on) telegram)?$/.test(q)) return 'telegram';
  const subject = q.replace(/ (?:on|with|in|using) (?:lyra(?: ai)?(?: on telegram)?|telegram|this bot)$/, '');
  if (/^(?:what can (?:i|you|lyra(?: ai)?|this bot) do(?: for me)?|what can (?:you|lyra) help (?:me )?with|what(?:'s| is) available(?: to me)?|(?:show me |list )?(?:your |lyra's )?(?:features|capabilities)|what (?:features|capabilities) (?:are (?:there|available)|do you have|does lyra have))$/.test(subject)) {
    return /\b(telegram|bot)\b/.test(q) ? 'telegram' : 'lyra';
  }
  return null;
}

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
  // A command that answers "not switched on yet" is not offered until it is.
  return COMMANDS.filter((row) => row.menus?.includes(menu) && (row.name !== 'checkin' || checkInOn())).map((row) => ({ command: row.name, description: row.description }));
}
