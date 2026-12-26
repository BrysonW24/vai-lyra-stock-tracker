/**
 * Surface identity - maps a pathname to a stable "surface" key + human label, so usage rolls up per
 * destination (all /tickers/NVDA, /tickers/AMD ... count as one "Ticker detail" surface). Pure.
 */

export const SURFACE_LABELS: Record<string, string> = {
  '/': 'Home',
  '/portfolio': 'Portfolio',
  '/holdings': 'Edit holdings',
  '/watchlist': 'Watchlist',
  '/plan': 'Plan a trade',
  '/trades': 'Your trades',
  '/twin': 'How you trade',
  '/radar': "Today's scan",
  '/small-caps': 'Small companies',
  '/emerging-winners': 'Rising names',
  '/models': 'AI models',
  '/ai-ops': 'AI Ops',
  '/market': 'The market by sector',
  '/themes': 'Themes',
  '/smart-money': 'Smart Money',
  '/investors': 'Well-known investors',
  '/data': 'Stored data',
  '/ipos': 'New listings',
  '/calendar': 'Calendar',
  '/wire': 'Latest news',
  '/findings': 'What Lyra found',
  '/intelligence': 'News that matters',
  '/filings': 'Company filings',
  '/fundamentals': 'Company figures',
  '/supply-chain': 'Who supplies whom',
  '/comparison': 'Compare names',
  '/world': 'The world today',
  '/charts': 'Charts',
  '/graph': 'Connections map',
  '/awards': 'Government contracts',
  '/flows': 'Insiders and expansion',
  '/commodities': 'Commodities',
  '/economy': 'Australian Economy',
  '/economy/chart-pack': 'RBA Chart Pack',
  '/paper-bot': 'Practice account',
  '/trading': 'Live trading (switched off)',
  '/simulation': 'What-if tests',
  '/strategy-lab': 'Test a rule',
  '/track-record': 'Track Record',
  '/calculators': 'Calculators',
  '/education': 'Guides',
  '/settings': 'Scan list',
  '/saved': 'Saved',
  '/goal': 'Your goal',
  '/goal/pictures': 'Your goal in six pictures',
  '/goal/set': 'Set a goal',
  '/test-an-idea': 'Test an idea',
  '/goal/why': 'Why you are ahead or behind',
  '/goal/message': 'Goal message',
  '/whats-new': "What's New",
  '/tickers': 'Ticker detail',
  '/usage': 'Your activity',
  '/onboarding': 'Setup',
  '/welcome': 'Welcome',
  '/account': 'Account',
  '/feedback': 'Your feedback',
  '/ask': 'Ask Lyra',
};

/** Collapse a pathname to its top-level surface key: '/' or '/<first-segment>'. */
export function normalizeSurface(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  const seg = pathname.split('/').filter(Boolean)[0];
  return seg ? `/${seg}` : '/';
}

const prettify = (seg: string) =>
  seg
    .replace(/^\//, '')
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ') || 'Home';

/** Human label for a surface key, falling back to a prettified segment. */
export function surfaceLabelFor(pathnameOrKey: string): string {
  const key = normalizeSurface(pathnameOrKey);
  return SURFACE_LABELS[key] ?? prettify(key);
}
