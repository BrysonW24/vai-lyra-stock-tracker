import {
  Banknote,
  BarChart3,
  Bookmark,
  Bot,
  BrainCircuit,
  BriefcaseBusiness,
  Building2,
  Calculator,
  CalendarDays,
  Coins,
  Compass,
  FileText,
  Fingerprint,
  FlaskConical,
  Gauge,
  Gem,
  GitCompare,
  Globe,
  GraduationCap,
  HeartPulse,
  Landmark,
  LayoutGrid,
  Microscope,
  Network,
  Newspaper,
  Palette,
  PieChart,
  Radar,
  Radio,
  ReceiptText,
  Rocket,
  Rss,
  ScrollText,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sunrise,
  Target,
  Telescope,
  TrendingUp,
  Trophy,
  Workflow,
} from 'lucide-react';
import type { ExploreBucket, ExploreItem } from '@/components/ExploreMenu';
import { BRIEFING_NAV_LABEL } from '@/lib/nav-labels';

/**
 * Every page of the app and the menu's five groups, in one list. The app's menu (AppShellClient) and
 * the landing page's tools section both read it, so a page added here shows in both and the count on
 * the landing page is worked out, never typed.
 */

// The full section map, grouped BY JOB (what you're trying to do), not by data type. A slim set of
// daily-drivers (`primary`) stays permanently on the rail / bottom bar; everything else lives one
// tap away in the grouped Explore drawer, so the ~30 research surfaces stop shouting at once. The
// cockpit-led Command page owns the first screen; Explore is the door to the depth behind it.
// `label` is the plain name the Explore menu shows; `was` is the name the page had before, kept so a
// search for it still finds the page. `menu: false` keeps a page off the Explore rows (it is reached
// from the menu's foot, from Settings, or by its address) while a bar that pinned it still works.
export type NavItem = ExploreItem & { primary?: boolean; menu?: false };

export const NAV_ITEMS: NavItem[] = [
  // YOUR DESK - what you own and act on
  { href: '/', label: 'Home', short: 'Home', icon: Gauge, bucket: 'desk', primary: true, gloss: 'Your book and what is setting up' },
  { href: '/portfolio', label: 'Portfolio', short: 'Portfolio', icon: BriefcaseBusiness, bucket: 'desk', primary: true, gloss: 'What you own and how it is doing' },
  { href: '/watchlist', label: 'Watchlist', short: 'Watchlist', icon: Star, bucket: 'desk', primary: true, gloss: 'Names you follow, and the levels you set' },
  { href: '/plan', label: 'Plan a trade', was: 'Trade Plan', short: 'Plan', icon: Target, bucket: 'desk', gloss: 'Size and cost for one name' },
  { href: '/trades', label: 'Your trades', was: 'Trade Log', short: 'Trades', icon: ReceiptText, bucket: 'desk', gloss: 'Every trade you have logged' },
  { href: '/twin', label: 'How you trade', was: 'Your Twin', short: 'Twin', icon: Fingerprint, bucket: 'desk', gloss: 'What Lyra has learned about you' },
  // DISCOVER - find the next opportunity
  { href: '/radar', label: "Today's scan", was: 'Signal Radar', short: 'Radar', icon: Radar, bucket: 'discover' },
  { href: '/small-caps', label: 'Small companies', was: 'Small Caps', short: 'SmCaps', icon: Microscope, bucket: 'discover' },
  { href: '/emerging-winners', label: 'Rising names', was: 'Emerging Winners', short: 'Winners', icon: TrendingUp, bucket: 'discover' },
  { href: '/themes', label: 'Themes', was: 'World Radar', short: 'Themes', icon: Globe, bucket: 'discover' },
  { href: '/smart-money', label: 'Smart Money', short: 'Smart $', icon: Banknote, bucket: 'discover' },
  { href: '/investors', label: 'Well-known investors', was: 'Investor Radar', short: 'Funds', icon: Landmark, bucket: 'discover' },
  { href: '/ipos', label: 'New listings', was: 'IPO Radar', short: 'IPOs', icon: Rocket, bucket: 'discover' },
  { href: '/calendar', label: 'Calendar', short: 'Calendar', icon: CalendarDays, bucket: 'discover' },
  { href: '/wire', label: 'Latest news', was: 'Live Wire', short: 'Wire', icon: Rss, bucket: 'discover' },
  { href: '/findings', label: 'What Lyra found', was: 'Opportunity Findings', short: 'Find', icon: Telescope, bucket: 'discover' },
  // RESEARCH - dig into the evidence
  { href: '/briefing', label: BRIEFING_NAV_LABEL, short: 'Brief', icon: Radio, bucket: 'research' },
  { href: '/updates', label: 'Updates', short: 'Updates', icon: Sunrise, bucket: 'research' },
  { href: '/intelligence', label: 'News that matters', was: 'Intelligence', short: 'Intel', icon: Newspaper, bucket: 'research' },
  { href: '/filings', label: 'Company filings', was: 'Filings & Evidence', short: 'Filings', icon: FileText, bucket: 'research' },
  { href: '/fundamentals', label: 'Company figures', was: 'Fundamentals', short: 'Fundies', icon: BarChart3, bucket: 'research' },
  { href: '/supply-chain', label: 'Who supplies whom', was: 'Supply Chain', short: 'Chain', icon: Workflow, bucket: 'research' },
  { href: '/comparison', label: 'Compare names', was: 'Comparison Lab', short: 'Compare', icon: GitCompare, bucket: 'research' },
  { href: '/world', label: 'The world today', short: 'World', icon: LayoutGrid, bucket: 'research' },
  { href: '/charts', label: 'Charts', short: 'Charts', icon: PieChart, bucket: 'research' },
  { href: '/graph', label: 'Connections map', was: 'Investigation Graph', short: 'Graph', icon: Network, bucket: 'research' },
  { href: '/awards', label: 'Government contracts', was: 'Gov Awards', short: 'Awards', icon: ScrollText, bucket: 'research' },
  { href: '/flows', label: 'Insiders and expansion', was: 'Capital Flows', short: 'Flows', icon: Building2, bucket: 'research' },
  { href: '/commodities', label: 'Commodities', short: 'Commod', icon: Gem, bucket: 'research' },
  { href: '/economy', label: 'Australian Economy', short: 'Economy', icon: HeartPulse, bucket: 'research' },
  { href: '/data', label: 'Stored data', short: 'Data', icon: BarChart3, bucket: 'research', gloss: 'Market events, event risks, fundamentals and valuation figures, as stored', menu: false },
  // PRACTICE - test ideas with no real money
  { href: '/paper-bot', label: 'Practice account', was: 'Paper Bot', short: 'Paper Bot', icon: Bot, bucket: 'practice', primary: true },
  { href: '/simulation', label: 'What-if tests', was: 'Simulation Lab', short: 'Simulate', icon: Calculator, bucket: 'practice' },
  { href: '/strategy-lab', label: 'Test a rule', was: 'Strategy Lab', short: 'Strategy', icon: FlaskConical, bucket: 'practice' },
  { href: '/track-record', label: 'Track Record', short: 'Record', icon: Trophy, bucket: 'practice', gloss: 'How past signals did' },
  { href: '/calculators', label: 'Calculators', short: 'Calc', icon: Coins, bucket: 'practice' },
  // LEARN & SET UP
  // Live trading is the real-money desk, switched off, so it does not sit under "no real money" (audit V4-034, V4-046).
  { href: '/trading', label: 'Live trading (switched off)', short: 'Live (off)', icon: ShieldCheck, bucket: 'learn', menu: false },
  { href: '/education', label: 'Guides', was: 'Education', short: 'Learn', icon: GraduationCap, bucket: 'learn' },
  { href: '/settings', label: 'Scan list', was: 'Settings', short: 'Scan list', icon: SlidersHorizontal, bucket: 'learn', gloss: 'The names Lyra scans', menu: false },
  { href: '/account/appearance', label: 'Appearance', short: 'Appearance', icon: Palette, bucket: 'learn', gloss: 'Theme, Simple or Full view, and the short menu', menu: false },
  { href: '/saved', label: 'Saved', short: 'Saved', icon: Bookmark, bucket: 'learn' },
  { href: '/whats-new', label: "What's New", short: 'New', icon: Sparkles, bucket: 'learn', menu: false },
  { href: '/models', label: 'AI models', was: 'Model Lab', short: 'Models', icon: BrainCircuit, bucket: 'learn' },
];

// The menu's groups. Each has its own tint (ExploreMenu) so the eye learns the group by colour.
export type NavBucket = ExploreBucket & { blurb: string; color: string };

export const NAV_BUCKETS: NavBucket[] = [
  { id: 'desk', label: 'Your desk', icon: Gauge, blurb: 'What you own and act on', color: 'var(--lyra-blue-info)' },
  { id: 'discover', label: 'Discover', icon: Compass, blurb: 'Find the next opportunity', color: 'var(--lyra-positive)' },
  { id: 'research', label: 'Research', icon: Search, blurb: 'Dig into the evidence', color: 'var(--lyra-pending)' },
  { id: 'practice', label: 'Practice', icon: FlaskConical, blurb: 'Test ideas with no real money', color: 'var(--lyra-accent)' },
  { id: 'learn', label: 'Learn', icon: GraduationCap, blurb: 'Get better, tune the rules', color: 'var(--lyra-ink-2)' },
];

/** The pages the menu lists: every page not kept off it, and the briefing only while it is switched on. */
export function menuPages(briefingOn: boolean): NavItem[] {
  return NAV_ITEMS.filter((item) => item.menu !== false && (briefingOn || item.href !== '/briefing'));
}

/** The menu's groups, each with its pages in menu order. */
export function menuGroups(briefingOn: boolean): (NavBucket & { items: NavItem[] })[] {
  const pages = menuPages(briefingOn);
  return NAV_BUCKETS.map((bucket) => ({ ...bucket, items: pages.filter((item) => item.bucket === bucket.id) }));
}
