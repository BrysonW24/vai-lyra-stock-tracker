import { themeOf } from '@/lib/circle/briefing-edition';
import { rows } from '@/lib/circle/read-sources';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const list = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);

/**
 * Whether the signed-in reader muted a name, or a topic it belongs to: the rule Test an idea and the evening message
 * use. Null when it could not be read, so a screen can show no idea rather than one they asked not to see.
 */
export async function readMuted(): Promise<((symbol: string) => boolean) | null> {
  try {
    const client = await createSupabaseServerClient();
    const user = client ? (await client.auth.getUser()).data.user : null;
    if (!client || !user) return null;
    const [prefs] = await rows<Record<string, unknown>>((client as unknown as SupabaseLike).from('user_alert_preferences').select('muted_symbols, muted_themes').eq('user_id', user.id).limit(1));
    const names = new Set(list(prefs?.muted_symbols).map((name) => name.toUpperCase()));
    const themes = new Set(list(prefs?.muted_themes));
    return (symbol) => names.has(symbol.toUpperCase()) || themeOf(symbol).some((theme) => themes.has(theme));
  } catch {
    return null;
  }
}
