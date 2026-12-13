/** What Lyra knows is a chat's own, to keep out of a public suggestion. Null = not someone using Lyra. */
import { CircleStore } from '@/lib/circle/store';
import { pairedUserForChat } from '@/lib/notifications/telegram-pairing';
import type { SupabaseLike } from '@/lib/subscribe-store';
import type { Personal } from './public-text';

export async function symbolsFor(client: SupabaseLike, userId: string): Promise<string[]> {
  const lists = await Promise.all(
    ['portfolio_positions', 'watchlist_items'].map(async (table) => {
      const { data } = await client.from(table).select('symbol').eq('user_id', userId);
      return ((data ?? []) as Array<{ symbol?: unknown }>).map((row) => String(row.symbol ?? ''));
    }),
  );
  return lists.flat().filter(Boolean);
}

export async function personalForChat(chatId: string, firstName: string, client: SupabaseLike | null, store: CircleStore = new CircleStore()): Promise<Personal | null> {
  const member = await store.getMember(chatId).catch(() => null);
  const userId = client ? await pairedUserForChat(client, chatId).catch(() => null) : null;
  if (!member && !userId) return null;
  const others = member ? await store.members().catch(() => []) : [];
  return {
    privateRoute: Boolean(member),
    names: [firstName, ...others.map((other) => other.name)],
    tickers: [...(member?.holdings ?? []), ...(client && userId ? await symbolsFor(client, userId).catch(() => []) : [])],
  };
}
