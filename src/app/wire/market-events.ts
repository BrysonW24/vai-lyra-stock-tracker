import { checkedNotices } from '@/lib/market/ex-dividend-notices';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export interface MarketEvent {
  id: string;
  kind: 'index_move' | 'theme_move' | 'name_move' | 'drawdown' | 'scheduled';
  subject: string;
  region: 'asia' | 'europe' | 'us';
  session_date: string;
  detected_at: string;
  move_pct: number | null;
  themes: string[];
  evidence: { title?: string; names?: unknown[]; window_sessions?: number };
  source_name: string | null;
  source_url: string | null;
  read_at: string | null;
  /** Set on an ex-dividend notice whose ticker could not be checked to be the same company still. */
  company_check?: 'unread';
}

type MarketEventsRead =
  | { status: 'available'; events: MarketEvent[] }
  | { status: 'unconfigured' | 'unavailable' };

export async function readMarketEvents(): Promise<MarketEventsRead> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return { status: 'unconfigured' };

    const { data, error } = await supabase
      .from('market_events')
      .select('id,kind,subject,region,session_date,detected_at,move_pct,themes,evidence,source_name,source_url,read_at')
      .order('session_date', { ascending: false })
      .order('detected_at', { ascending: false })
      .order('id')
      .limit(8)
      .returns<MarketEvent[]>();

    return error || !data ? { status: 'unavailable' } : { status: 'available', events: await checkedNotices(data) };
  } catch {
    return { status: 'unavailable' };
  }
}
