/**
 * What the data behind a screen IS, in one place (board row 561). The header, the banner and Ask Lyra all say
 * it from here, so Solo cannot tell the reader "scores refresh from public prices" while the chat answers
 * "sample data". Three cases: a deploy with accounts and a live scan, Solo (no accounts, device-local book),
 * and the plain demo.
 */
export interface DataSource {
  /** True when no accounts backend is configured: Solo mode. */
  soloMode: boolean;
  /** Where the dashboard rows came from. */
  generatedFrom: 'supabase' | 'demo';
}

export interface DataSourceWords {
  /** The header badge's tooltip. */
  headerTitle: string;
  /** The banner on a phone. */
  bannerShort: string;
  /** The banner on a wide screen. */
  bannerLong: string;
  /** The grounding line the chat is told, as fact. */
  chatLine: string;
}

export function dataSourceWords({ soloMode, generatedFrom }: DataSource): DataSourceWords {
  if (soloMode) {
    return {
      headerTitle: 'Solo mode - device-local book and settings; market scores refresh from public prices when available',
      bannerShort: 'Solo - saved on this device. Samples are labelled.',
      bannerLong:
        'Solo mode - your book, watchlist and trade log are saved on this device. Market scores refresh from public prices when available; seeded context panels are labelled Sample.',
      chatLine:
        'DATA SOURCE: Solo mode. Scores are refreshed from public prices when available, and are worked out on daily bars as of the last scan - they are not real-time. Only panels labelled Sample are seeded examples; do not call the scores or prices sample data. The market strip is sample (see MACRO).',
    };
  }
  if (generatedFrom === 'demo') {
    return {
      headerTitle: 'Demo data - illustrative sample signals, not a live market scan',
      bannerShort: 'Demo data - sample signals, not a live scan.',
      bannerLong: 'Demo data - signals shown are illustrative samples, not a live market scan. Connect a live data source to go live.',
      chatLine: 'DATA SOURCE: demo data. Every signal and price here is an illustrative SAMPLE, not a live market scan. Say so when asked where the data comes from.',
    };
  }
  return {
    headerTitle: 'Live scan',
    bannerShort: 'Live scan',
    bannerLong: 'Live scan',
    chatLine: 'DATA SOURCE: Lyra\'s own scan of public market prices, worked out on daily bars. It is not a sample.',
  };
}
