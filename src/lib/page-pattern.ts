/**
 * The page an address belongs to, as its route is written in the code: every stock page is '/tickers/[symbol]'.
 * Visitor counts send this and never the address. An address no page here matches is '/other', so a page missing
 * from the list, or an address someone typed, is counted without saying what it was.
 */
export const OTHER_PAGE = '/other';

const PAGES = [
  '/',
  '/account', '/account/advanced', '/account/ai', '/account/appearance', '/account/changes', '/account/data', '/account/data/handling',
  '/account/how-it-works', '/account/knows', '/account/knows/where', '/account/messages', '/account/notifications', '/account/profile', '/account/schedule',
  '/ai-ops', '/ai-ops/pilot-gates', '/ask', '/auth/forgot-pin', '/auth/login', '/auth/new-pin', '/auth/signup', '/awards', '/briefing', '/calculators', '/calendar', '/charts',
  '/commodities', '/commodities/[slug]', '/comparison', '/data', '/disclaimer', '/economy', '/economy/chart-pack', '/economy/how-to-read', '/economy/[figure]',
  '/education', '/education/glossary', '/education/lesson/[track]/[n]', '/education/path', '/education/practice', '/education/progress', '/education/topics',
  '/education/topics/[id]', '/education/tracks', '/education/tracks/[track]', '/emerging-winners', '/emerging-winners/[symbol]', '/feedback', '/filings', '/filings/[accession]',
  '/findings', '/flows', '/fundamentals', '/goal', '/goal/message', '/visual-library/goal-message', '/goal/pictures', '/goal/set', '/graph', '/holdings', '/intelligence', '/intelligence/[story]', '/investors', '/ipos', '/ipos/[symbol]', '/market', '/market/[sector]', '/models', '/goal/why',
  '/onboarding', '/onboarding/activation', '/paper', '/paper-bot', '/plan', '/portfolio', '/portfolio/sold', '/privacy', '/radar', '/saved', '/settings', '/settings/rules', '/portfolio/index-or-stocks',
  '/simulation', '/small-caps', '/small-caps/[symbol]', '/smart-money', '/story', '/strategy-lab', '/subscribe', '/supply-chain', '/supply-chain/how-to-read',
  '/supply-chain/[link]', '/support', '/telegram', '/terms', '/test-an-idea', '/themes', '/themes/[slug]', '/themes/[slug]/idea', '/themes/[slug]/[part]', '/themes/[slug]/[part]/all', '/tickers/[symbol]', '/tickers/[symbol]/events', '/tickers/[symbol]/more', '/today', '/track-record', '/track-record/trade/[id]',
  '/trades', '/trading', '/transparency', '/transparency/helpers', '/transparency/measures', '/twin', '/updates', '/updates/read', '/usage', '/visual-library',
  '/visual-library/calendar', '/visual-library/market-mood', '/visual-library/markets', '/visual-library/new-this-week', '/visual-library/ones-to-watch', '/visual-library/picks-proof', '/visual-library/pretend-trade', '/visual-library/test-an-idea', '/watchlist', '/welcome', '/whats-new', '/wire', '/visual-library/goal-why', '/visual-library/moves-together', '/transparency/built-first', '/transparency/can-do', '/transparency/can-do/[group]', '/transparency/can-do/[group]/[item]', '/transparency/limits', '/transparency/limits/[item]', '/transparency/models', '/transparency/models/[job]', '/transparency/parts/[group]', '/transparency/parts/[group]/[item]', '/transparency/routes', '/transparency/routes/[route]', '/transparency/rules', '/transparency/tests', '/transparency/tests/[item]',
  '/world', '/world/changed', '/world/links', '/world/mood', '/world/then', '/world/[chart]', '/world/then/[route]',
];

const partsOf = (path: string) => path.split('/').filter(Boolean);
// A page with a written address comes before one that takes a name: /economy/chart-pack is not a figure.
const WRITTEN = new Set(PAGES.filter((page) => !page.includes('[')));
const NAMED = PAGES.filter((page) => page.includes('[')).map((page) => ({ page, parts: partsOf(page) }));

export function pagePattern(pathname: string | null | undefined): string {
  if (!pathname) return OTHER_PAGE;
  const parts = partsOf(pathname);
  const written = `/${parts.join('/')}`;
  if (WRITTEN.has(written)) return written;
  return NAMED.find((page) => page.parts.length === parts.length && page.parts.every((part, i) => part.startsWith('[') || part === parts[i]))?.page ?? OTHER_PAGE;
}

/** An event with its address cut to the page's pattern, with no query and no hash. Null, which sends nothing, when it can't be read. */
export function withoutAddress<E extends { url: string }>(event: E): E | null {
  try {
    const { origin, pathname } = new URL(event.url, window.location.origin);
    return { ...event, url: `${origin}${pagePattern(pathname)}` };
  } catch {
    return null;
  }
}
