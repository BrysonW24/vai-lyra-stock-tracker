'use client';
import { Sentences } from '@/components/Sentences';
import { TAP } from '@/lib/tap';

import { ACCOUNT_BARS_NOTE } from '@/lib/format';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { DualLauncher } from '@/components/DualLauncher';
import { RatingPrompt } from '@/components/RatingPrompt';
import { DemoConversionCta } from '@/components/DemoConversionCta';
import { SetupReconfirm } from '@/components/onboarding/SetupReconfirm';
import {
  BarChart3,
  Banknote,
  Bell,
  Bot,
  Bookmark,
  BriefcaseBusiness,
  CalendarDays,
  Calculator,
  Coins,
  Trophy,
  FileText,
  Gem,
  HeartPulse,
  House,
  FlaskConical,
  Gauge,
  GitCompare,
  Globe,
  GraduationCap,
  Landmark,
  Megaphone,
  Microscope,
  Network,
  Palette,
  Newspaper,
  Radio,
  PieChart,
  Pin,
  Radar,
  Rocket,
  Rss,
  ScrollText,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sunrise,
  BrainCircuit,
  Star,
  Workflow,
  Wand2,
  ReceiptText,
  Telescope,
  Fingerprint,
  Target,
  LayoutGrid,
  X,
  Compass,
  Search,
  TrendingUp,
  Building2,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { DashboardData } from '@/types/scanner';
import { LegalLinks } from '@/components/LegalLinks';
import { useRelativeTime } from '@/lib/use-relative-time';
import { scanFreshness, STALE_AFTER_HOURS } from '@/lib/scan-freshness';
import { APP_VERSION } from '@/lib/version';
import { DataMark } from '@/components/phone/DataLabel';
import { BrandLogo } from '@/components/BrandLogo';
import { DataUnavailable, needsLiveData } from '@/components/DataUnavailable';
import { AlertStatusBadge } from '@/components/AlertStatusBadge';
import { OfflineBanner } from '@/components/OfflineBanner';
import { AccountMenu } from '@/components/AccountMenu';
import { useModalDialog } from '@/components/useModalDialog';
import { CHANGE_SETUP_HREF } from '@/lib/onboarding-beat';
import { TickerQuickSearch } from '@/components/TickerQuickSearch';
import { captureInteraction } from '@/lib/twin/capture';
import { NavCustomizer } from '@/components/NavCustomizer';
import { getPrimaryHrefs, setPrimaryHrefs, clearPrimaryHrefs, sanitizePrimaries } from '@/lib/nav-prefs';
import { ExploreMenu, type ExploreBucket, type ExploreItem } from '@/components/ExploreMenu';
import { ViewModeToggle } from '@/components/simple/ViewModeToggle';
import { DEFAULT_VIEW_MODE, SHORT_NAV_HREFS, VIEW_HINT_SLOT_ID, SHORT_NAV_NAMES, SIMPLE_NAV_HREFS, SIMPLE_NAV_NAMES, type ViewMode } from '@/lib/view-mode';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { openLauncher } from '@/lib/launcher-events';
import { BRIEFING_NAV_LABEL, briefingNavLabel } from '@/lib/nav-labels';
import { ICON } from '@/components/ScreenKit';
import { dataSourceWords } from '@/lib/data-source-words';

// The full section map, grouped BY JOB (what you're trying to do), not by data type. A slim set of
// daily-drivers (`primary`) stays permanently on the rail / bottom bar; everything else lives one
// tap away in the grouped Explore drawer, so the ~30 research surfaces stop shouting at once. The
// cockpit-led Command page owns the first screen; Explore is the door to the depth behind it.
// `label` is the plain name the Explore menu shows; `was` is the name the page had before, kept so a
// search for it still finds the page. `menu: false` keeps a page off the Explore rows (it is reached
// from the menu's foot, from Settings, or by its address) while a bar that pinned it still works.
type NavItem = ExploreItem & { primary?: boolean; menu?: false };

const navItems: NavItem[] = [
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
  { href: '/track-record', label: 'How past signals did', was: 'Track Record', short: 'Record', icon: Trophy, bucket: 'practice' },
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

// The daily destinations on the phone bar and the standard Simple desktop header.
function desktopTab(current: boolean) {
  return `inline-flex min-h-11 min-w-11 items-center justify-center rounded-control px-[12px] text-sub ${current ? 'font-semibold text-blue-info' : 'text-ink-2 hover:bg-well hover:text-ink'}`;
}

const PHONE_NAV_HREFS = ['/', '/watchlist', '/portfolio', '/updates'];

// The menu's groups. Each has its own tint (ExploreMenu) so the eye learns the group by colour.
const NAV_BUCKETS: (ExploreBucket & { blurb: string; color: string })[] = [
  { id: 'desk', label: 'Your desk', icon: Gauge, blurb: 'What you own and act on', color: 'var(--lyra-blue-info)' },
  { id: 'discover', label: 'Discover', icon: Compass, blurb: 'Find the next opportunity', color: 'var(--lyra-positive)' },
  { id: 'research', label: 'Research', icon: Search, blurb: 'Dig into the evidence', color: 'var(--lyra-pending)' },
  { id: 'practice', label: 'Practice', icon: FlaskConical, blurb: 'Test ideas with no real money', color: 'var(--lyra-accent)' },
  { id: 'learn', label: 'Learn', icon: GraduationCap, blurb: 'Get better, tune the rules', color: 'var(--lyra-ink-2)' },
];

const NAV_BY_HREF = new Map(navItems.map((item) => [item.href, item]));

// The bottom bar / rail defaults, and how far the user may customise it. Home stays optional now -
// the user owns the bar - but we keep at least one primary so the bar is never empty, and cap the
// count so it stays scannable next to the permanent Explore control.
const DEFAULT_PRIMARY_HREFS = navItems.filter((item) => item.primary).map((item) => item.href);
const MIN_PRIMARIES = 1;
const MAX_PRIMARIES = 5;
// The set of hrefs the primary bar may contain - the live section map keys. Bound once so the pure
// sanitizePrimaries (in nav-prefs, unit-tested) can validate/dedupe/clamp a stored bar.
const VALID_PRIMARY_HREFS: ReadonlySet<string> = new Set(NAV_BY_HREF.keys());
const sanitizePrimaryHrefs = (hrefs: string[]) => sanitizePrimaries(hrefs, VALID_PRIMARY_HREFS, MAX_PRIMARIES);

// Lyra colour ramp - nav icons ascend through the brand palette and descend back
// (ping-pong), so the rail reads as one continuous Lyra gradient wave. Token vars,
// mapped to the nearest TOKENS.md entry (cyan -> blue-info, violet -> pending).
const LYRA_RAMP = [
  'var(--lyra-blue-deep)',
  'var(--lyra-blue-info)',
  'var(--lyra-positive)',
  'var(--lyra-accent)',
  'var(--lyra-negative-soft)',
  'var(--lyra-pending)',
];
function rampColor(index: number): string {
  const period = LYRA_RAMP.length * 2 - 2;
  const pos = index % period;
  return LYRA_RAMP[pos < LYRA_RAMP.length ? pos : period - pos];
}

export interface AppShellProps {
  showBriefingInExplore?: boolean;
  /** Feedback becomes a GitHub issue here, so Explore has "Your feedback" beside Send feedback. */
  showYourFeedback?: boolean;
  data: DashboardData;
  children: ReactNode;
  /**
   * Which shell to draw. Pages do not pass this - the server `AppShell` wrapper reads the
   * visitor's cookie and hands it down, so the first byte of HTML already carries the right nav.
   */
  viewMode?: ViewMode;
  /** The reader's "Short navigation" setting. Off unless they turned it on; Simple view only. */
  shortNav?: boolean;
  /** A visitor with no account on a public page (/updates, /whats-new): no Live chip, alert badge, bell or avatar - a Sign in link instead. */
  signedOut?: boolean;
  /** This page's own figures are among what Ask answers from (the economy pages), so Ask's source line names them. */
  pageFigures?: boolean;
}

/**
 * The interactive shell. Render it through `AppShell` (the server wrapper in ./AppShell), which
 * resolves the view mode; import this directly only where there is no request to read (tests).
 */
export function AppShellClient({ data, children, viewMode = DEFAULT_VIEW_MODE, shortNav = false, signedOut = false, showBriefingInExplore = true, showYourFeedback = false, pageFigures = false }: AppShellProps) {
  const ago = useRelativeTime();
  const pathname = usePathname();
  const isSimple = viewMode === 'simple';
  const soloMode = !isSupabaseConfigured();
  // Boundary-aware: /paper-bot must not also light up /paper (startsWith without the '/' boundary).
  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(href + '/'));
  const navScrollRef = useRef<HTMLDivElement>(null);

  // Explore drawer: the ~30 non-daily surfaces live here, grouped by job. Close on navigation and on
  // Escape so it never traps the user. exploreActive lights the Explore control when the current route
  // is one of the drawer's surfaces (not a primary), so you always know you are "inside" Explore.
  const [exploreOpen, setExploreOpen] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const closeExplore = () => {
    setExploreOpen(false);
    setCustomizing(false);
  };

  // The user's own bottom-bar layout. Null until loaded from storage, so SSR and the first client paint
  // both render the built-in defaults (no hydration mismatch); their saved layout swaps in after mount.
  const [customPrimaries, setCustomPrimaries] = useState<string[] | null>(null);
  useEffect(() => {
    const saved = getPrimaryHrefs();
    if (saved) {
      const clean = sanitizePrimaryHrefs(saved);
      if (clean.length >= MIN_PRIMARIES) setCustomPrimaries(clean);
    }
  }, []);

  // Simple view pins its own six (or the short bar, if chosen); a custom bar belongs to Full view.
  const short = isSimple && shortNav;
  // The everyday view has the same six destinations at both sizes. Full view keeps
  // its custom rail, as does the separately chosen short navigation.
  const daily = isSimple && !short;
  const primaryHrefs: string[] = short
    ? [...SHORT_NAV_HREFS]
    : isSimple
      ? [...SIMPLE_NAV_HREFS]
      : (customPrimaries ?? DEFAULT_PRIMARY_HREFS);
  const named = (item: NavItem): NavItem => {
    const name = short ? SHORT_NAV_NAMES[item.href] : isSimple ? SIMPLE_NAV_NAMES[item.href] : undefined;
    if (name) return { ...item, label: name, short: name };
    // The briefing shows in the menu only while it is on (showBriefingInExplore is that switch); a bar
    // that pinned it keeps it, so there its name says paused while the briefing is off.
    return item.href === '/briefing' ? { ...item, label: briefingNavLabel(showBriefingInExplore) } : item;
  };
  const exploreName = short ? 'Research' : 'Explore';
  const exploreItems = showBriefingInExplore ? navItems : navItems.filter(({ href }) => href !== '/briefing');
  // The menu is the same in Simple and Full view: every page, under its plain name.
  const menuItems = exploreItems.filter((item) => item.menu !== false).map(named);
  const primaryItems = primaryHrefs.map((href) => NAV_BY_HREF.get(href)).filter((i): i is NavItem => Boolean(i)).map(named);

  const phoneHrefs = short ? primaryHrefs : !isSimple && customPrimaries ? customPrimaries : PHONE_NAV_HREFS;
  const phoneItems = phoneHrefs.map((href) => NAV_BY_HREF.get(href)).filter((i): i is NavItem => Boolean(i)).map(named).map((item) => ({
    ...item,
    icon: item.href === '/' ? House : item.href === '/updates' ? TrendingUp : item.icon,
  }));

  // Persist an edited bar. Landing exactly on the defaults clears the override, so a future change to the
  // defaults still reaches the user; any other layout is saved as their explicit choice.
  const applyPrimaries = (hrefs: string[]) => {
    const clean = sanitizePrimaryHrefs(hrefs);
    if (clean.length < MIN_PRIMARIES) return;
    const isDefault =
      clean.length === DEFAULT_PRIMARY_HREFS.length && clean.every((h, i) => h === DEFAULT_PRIMARY_HREFS[i]);
    if (isDefault) {
      clearPrimaryHrefs();
      setCustomPrimaries(null);
    } else {
      setPrimaryHrefs(clean);
      setCustomPrimaries(clean);
    }
  };
  const resetPrimaries = () => {
    clearPrimaryHrefs();
    setCustomPrimaries(null);
  };

  // Explore is lit only on a page its menu lists (a sub-page counts: /themes/power-grid), never on
  // a page reached another way: Account and its pages from the profile button, /settings, a ticker
  // (walk 20 Dec: Explore was lit on every /account page).
  const onMenuPage = menuItems.some((item) => isActive(item.href));
  const exploreActive = onMenuPage && !primaryItems.some((item) => isActive(item.href));
  const phoneExploreActive = onMenuPage && !phoneItems.some((item) => isActive(item.href));
  useEffect(() => {
    closeExplore();
  }, [pathname]);
  // Keyboard (audit V4-156): focus goes to Close and stays inside the panel, and comes back to the
  // Explore button afterwards. Escape steps back one level: out of customise mode first, then out.
  const explorePanelRef = useRef<HTMLDivElement>(null);
  const exploreCloseRef = useRef<HTMLButtonElement>(null);
  useModalDialog({
    open: exploreOpen,
    container: explorePanelRef,
    initialFocus: exploreCloseRef,
    onEscape: () => (customizing ? setCustomizing(false) : closeExplore()),
  });

  // Trading-twin cadence: one session_open per full load (deduped in the capture helper). Inert until
  // the user opts in - the server enforces the consent gate.
  useEffect(() => {
    captureInteraction({ eventType: 'session_open' });
  }, []);

  // What's New dot: only when THIS version has not been seen. A hardcoded always-on badge
  // trains users to ignore it - the whole point of the megaphone. Visiting /whats-new
  // stamps the version; state starts false so SSR and first client paint agree.
  const [hasUnseenRelease, setHasUnseenRelease] = useState(false);
  useEffect(() => {
    try {
      if (pathname === '/whats-new') {
        localStorage.setItem('lyra.seenVersion', APP_VERSION);
        setHasUnseenRelease(false);
      } else {
        setHasUnseenRelease(localStorage.getItem('lyra.seenVersion') !== APP_VERSION);
      }
    } catch {
      /* storage unavailable (private mode) - no dot beats a permanent dot */
    }
  }, [pathname]);

  // Each page renders its own AppShell, so the mobile bottom-nav re-mounts on every
  // navigation and its horizontal scroll resets to the start (Command first). Keep the
  // active tab scrolled into view so the user never has to scroll back to find it.
  useEffect(() => {
    const active = navScrollRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    active?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [pathname]);

  // Row 487: someone with no account reading /updates or /whats-new gets a plain page - the logo,
  // Create account and Sign in - not the app's rail, search, view switch and bottom bar.
  if (signedOut) {
    return (
      <div className="min-h-screen bg-ground text-ink">
        <a
          href="#main"
          className="sr-only left-3 top-3 z-[100] rounded-cell border border-line-strong bg-panel px-4 py-3 text-sm font-semibold text-ink shadow-xl focus:not-sr-only focus:fixed focus:inline-flex focus:min-h-11 focus:min-w-11 focus:items-center"
        >
          Skip to content
        </a>
        <header className="glass-chrome sticky top-0 z-20 border-b border-line" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-3 md:px-5">
            <Link href="/" aria-label="Lyra home" className={`mr-auto flex min-h-11 items-center ${TAP}`}>
              <BrandLogo size={26} showWordmark />
            </Link>
            <Link
              href="/auth/signup"
              className={`inline-flex min-h-11 items-center rounded-cell border border-accent-border bg-accent-tint px-3 text-sm font-medium text-accent transition hover:bg-accent/20 ${TAP}`}
            >
              Create account
            </Link>
            <Link
              href="/auth/login"
              className={`inline-flex min-h-11 items-center rounded-cell border border-line-strong bg-panel px-3 text-sm font-medium text-ink transition hover:text-accent ${TAP}`}
            >
              Sign in
            </Link>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto max-w-5xl px-3 py-2.5 outline-none md:px-5 md:py-4">
          {children}
        </main>
        <footer className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-2 border-t border-line px-3 py-2 text-xs text-ink-dim md:px-5">
          <span>Research only - not financial advice. Lyra never trades for you.</span>
          <LegalLinks className="inline-flex min-h-11 items-center px-2 underline underline-offset-2 transition hover:text-ink" />
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ground text-ink">
      {/* First stop on every page (audit V4-154): past the rail and the top bar in one press. */}
      <a
        href="#main"
        className="sr-only left-3 top-3 z-[100] rounded-cell border border-line-strong bg-panel px-4 py-3 text-sm font-semibold text-ink shadow-xl focus:not-sr-only focus:fixed focus:inline-flex focus:min-h-11 focus:min-w-11 focus:items-center"
      >
        Skip to content
      </a>
      {!daily && (
        <aside className="glass-chrome fixed bottom-0 left-0 top-0 z-30 hidden w-[72px] flex-col border-r border-line xl:flex">
          <Link href="/" aria-label="Lyra home" tabIndex={-1} className="grid h-14 shrink-0 place-items-center border-b border-line">
            <BrandLogo size={30} />
          </Link>
          {/* Slim rail: the daily-drivers, then one Explore door to everything else. The 30 research
              surfaces used to live here as an icon wall that outran the viewport - they now sit grouped
              in the Explore drawer, so the rail is scannable and the cockpit owns the screen. */}
          <nav
            aria-label="Sections"
            className="mt-2 flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {primaryItems.map((item, i) => (
              <Link
                key={item.href}
                href={item.href}
                title={item.label}
                aria-current={isActive(item.href) ? 'page' : undefined}
                className={`group relative flex min-h-11 w-16 flex-col items-center justify-center gap-0.5 rounded-cell py-1 transition ${
                  isActive(item.href) ? 'bg-accent-tint text-accent ring-1 ring-accent/40' : 'hover:bg-panel'
                }`}
              >
                <item.icon size={18} style={isActive(item.href) ? undefined : { color: rampColor(i) }} className={isActive(item.href) ? undefined : 'opacity-75 transition group-hover:opacity-100'} />
                <span data-rail-label className="max-w-full truncate text-xs leading-none">{item.short}</span>
              </Link>
            ))}
            {short && (
              <button
                type="button"
                onClick={() => openLauncher('chat')}
                aria-label="Ask Lyra"
                aria-haspopup="dialog"
                className="group relative flex min-h-11 w-16 shrink-0 flex-col items-center justify-center gap-0.5 rounded-cell py-1 text-ink-2 transition hover:bg-panel"
              >
                <Sparkles size={18} className="text-pending opacity-75 transition group-hover:opacity-100" />
                <span data-rail-label className="max-w-full truncate text-xs leading-none">Ask</span>
              </button>
            )}
            <span aria-hidden className="mb-1 mt-1 h-px w-7 shrink-0 bg-line" />
            <button
              type="button"
              data-tour="explore"
              onClick={() => setExploreOpen(true)}
              title={short ? exploreName : 'Explore everything'}
              aria-haspopup="dialog"
              aria-expanded={exploreOpen}
              className={`group relative flex min-h-11 w-16 flex-col items-center justify-center gap-0.5 rounded-cell py-1 transition ${
                exploreActive ? 'bg-accent-tint text-accent ring-1 ring-accent/40' : 'text-ink-2 hover:bg-panel'
              }`}
            >
              <LayoutGrid size={18} className={exploreActive ? undefined : 'opacity-75 transition group-hover:opacity-100'} />
              <span data-rail-label className="max-w-full truncate text-xs leading-none">{short ? exploreName : 'Explore'}</span>
            </button>
          </nav>
        </aside>
      )}

      {/* Room under the page for the fixed tab bar, so the footer's Disclaimer and Support can be
          reached at full scroll (walk 20 Dec: footer 718-812, bar from 740). The bar is its line (1)
          + 6 above + the 51px tab + max(safe area, 14) below; from xl the rail replaces it. */}
      <div className={`${daily ? '' : 'xl:pl-[72px] '}pb-[calc(58px+max(env(safe-area-inset-bottom),14px))] xl:pb-0`}>
        <header
          className="glass-chrome sticky top-0 z-20 border-b border-line"
          style={{ paddingTop: 'env(safe-area-inset-top)' }}
        >
          {/* Up to 1024px the header is tight: a tablet (768) left the search 1px wide (row 641), so the
                compact logo, a smaller gap and the time alone in the scan chip make room for it. The
                smaller gap starts at 640: signed in with touch, 640-767 had no room to spare. */}
          <div className={`flex h-[64px] items-center gap-[12px] px-[16px] sm:h-14 sm:gap-3 sm:px-3 md:px-5 sm:max-lg:gap-2 ${daily ? 'xl:h-[64px] xl:gap-[12px] xl:px-[16px]' : ''}`}>
            <Link href="/" aria-label="Lyra home" className={`hidden min-w-[150px] items-center lg:flex ${daily ? 'xl:hidden' : ''} ${TAP}`}>
              <BrandLogo size={26} showWordmark />
            </Link>
            <Link href="/" aria-label="Lyra home" className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center max-sm:-mx-[6px] lg:hidden ${daily ? 'xl:-mx-[6px] xl:flex' : ''}`}>
              <BrandLogo size={32} className="sm:max-xl:[&_svg]:size-[24px]" />
            </Link>
            <TickerQuickSearch daily={daily} />
            {daily && (
              <nav aria-label="Sections" className="mx-[4px] hidden flex-1 items-center xl:flex">
                {phoneItems.map((item) => (
                  <Link key={item.href} href={item.href} aria-current={isActive(item.href) ? 'page' : undefined} className={desktopTab(isActive(item.href))}>
                    {item.short}
                  </Link>
                ))}
                <button type="button" aria-haspopup="dialog" aria-label="Ask Lyra" onClick={() => openLauncher('chat')} className={desktopTab(false)}>
                  Ask
                </button>
                <button type="button" aria-haspopup="dialog" aria-expanded={exploreOpen} data-tour="explore" onClick={() => setExploreOpen(true)} className={desktopTab(phoneExploreActive)}>
                  Explore
                </button>
              </nav>
            )}

            {/* Market status: honest about demo vs live vs stale. Green pulse when the scan is
                live and fresh; amber static DEMO chip on sample data; amber/red "Stale" chip
                when the last scan failed/skipped or is older than ~2x the scan cadence, so a
                dead cron never keeps a confident green badge. */}
            {signedOut ? null : data.generatedFrom === 'demo' && soloMode ? null : data.generatedFrom === 'demo' ? (
              <span
                title="Demo data - illustrative sample signals, not a live market scan"
                className="hidden items-center gap-1.5 rounded-cell border border-accent-border/60 bg-accent-tint px-2 py-1.5 text-xs font-medium text-accent sm:flex"
              >
                <span className="inline-flex h-2 w-2 rounded-full bg-accent" />
                DEMO <DataMark kind="sample" />
              </span>
            ) : data.unavailable ? (
              <span
                title="Live data could not be loaded"
                className="hidden items-center gap-1.5 rounded-cell border border-negative/40 bg-negative/10 px-2 py-1.5 text-xs font-medium text-negative sm:flex"
              >
                <span className="inline-flex h-2 w-2 rounded-full bg-negative" />
                Unavailable
              </span>
            ) : (() => {
              const runFailed = data.latestRun.status === 'failed' || data.latestRun.status === 'skipped';
              const { stale, hoursAgo } = scanFreshness(data.latestRun.finishedAt);
              if (runFailed || stale) {
                const failed = runFailed;
                return (
                  <span
                    title={
                      failed
                        ? `Last scan ${data.latestRun.status} - data may be incomplete (${ago(data.latestRun.finishedAt)})`
                        : `Stale - last scan ${ago(data.latestRun.finishedAt)}, older than the ${STALE_AFTER_HOURS}h freshness window`
                    }
                    className={`hidden items-center gap-1.5 rounded-cell border px-2 py-1.5 text-xs font-medium sm:flex ${
                      failed
                        ? 'border-negative/40 bg-negative/10 text-negative'
                        : 'border-accent-border/60 bg-accent-tint text-accent'
                    }`}
                  >
                    <span className={`inline-flex h-2 w-2 rounded-full ${failed ? 'bg-negative' : 'bg-accent'}`} />
                    {!failed && data.latestRun.finishedAt ? <DataMark kind="stale" /> : null}
                    {!data.latestRun.finishedAt
                      ? 'No scan yet'
                      : failed
                      ? `Scan ${data.latestRun.status.toUpperCase()}`
                      : `${hoursAgo >= 24 ? `${Math.round(hoursAgo / 24)}d` : `${Math.round(hoursAgo)}h`} ago`}
                  </span>
                );
              }
              return (
                <span
                  title={`Alert scan finished ${ago(data.latestRun.finishedAt)}. Prices show their own source read times. ${ACCOUNT_BARS_NOTE} Scans about every 30 minutes.`}
                  className="hidden items-center gap-1.5 rounded-cell border border-positive/40 bg-positive-tint px-2 py-1.5 text-xs font-medium text-positive sm:flex"
                >
                  <span className="inline-flex h-2 w-2 rounded-full bg-positive" />
                  <span className="sm:max-lg:hidden">Scanned</span>
                  {/* Held width: the time arrives after load and must not push the header along. */}
                  <span className="inline-block min-w-[5.25rem] whitespace-nowrap">{ago(data.latestRun.finishedAt)}</span>
                </span>
              );
            })()}

            {/* The one switch between the calm front door and the full desk. Hidden on the
                narrowest screens where the header has no room - Settings carries it there. */}
            <span className={`hidden sm:inline-flex ${daily ? 'xl:hidden' : ''}`}>
              <ViewModeToggle mode={viewMode} />
            </span>

            {/* Row 520, A8: a phone bar is logo, search and account. Below 640px the alert pill and the
                Live Wire bell step out of the bar; the account menu carries both (its button opens on
                the alert mode, and it lists Live Wire). */}
            {!signedOut && (
              <span className={`hidden sm:contents ${daily ? 'xl:hidden' : ''}`}>
            <AlertStatusBadge />

            {/* Live Wire shortcut - the feed is one tap from anywhere. The icon has no
                status dot: a green dot looked like another unread notice on a phone. From 640 to
                767 it stays in the account menu instead: signed in, with the scan pill at its
                longest and touch-sized buttons, the bar ran 31px past the screen there. */}
            <Link
              href="/wire"
              title="Latest news - the live signal feed"
              aria-label="Latest news"
              className={`relative hidden h-11 w-11 shrink-0 place-items-center rounded-cell border border-line-strong bg-panel text-ink-2 transition hover:border-positive/40 md:grid hover:text-positive sm:h-9 sm:w-9 ${TAP}`}
            >
              <Bell size={16} />
            </Link>
              </span>
            )}

            {/* Megaphone -> in-product changelog (Wiz pattern). Amber dot = an UNSEEN release.
                Not on a phone: the bar has no room for it there (it cut the search box to
                "Search a"), and the account menu already carries "What's new" - with this dot on
                its button there, so an unseen release is still signalled. Shown from 1024: at 768
                to 1023 with touch it and Change my setup pushed the bar past the screen, and the
                account menu carries both. */}
            <Link
              href="/whats-new"
              title="What's new"
              aria-label="What's new"
              className={`relative hidden h-9 w-9 shrink-0 place-items-center rounded-cell border border-line-strong bg-panel text-ink-2 transition hover:text-ink lg:grid ${daily ? 'xl:hidden' : ''} ${TAP}`}
            >
              <Megaphone size={16} />
              {hasUnseenRelease && (
                <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-accent ring-2 ring-panel" />
              )}
            </Link>

            {signedOut ? (
              <Link
                href="/auth/login"
                className={`inline-flex min-h-[44px] items-center rounded-cell border border-line-strong bg-panel px-3 text-sm font-medium text-ink transition hover:text-accent sm:min-h-9 ${TAP}`}
              >
                Sign in
              </Link>
            ) : (
              <>
            {/* Plain /onboarding sends a visitor who has finished setup straight back home, so
                this button did nothing. The replay address opens it on their own answers. */}
            <Link
              href={CHANGE_SETUP_HREF}
              title="Change my setup"
              aria-label="Change my setup"
              className={`hidden h-9 w-9 shrink-0 place-items-center rounded-cell border border-line-strong bg-panel text-ink-2 transition hover:text-ink lg:grid ${daily ? 'xl:hidden' : ''} ${TAP}`}
            >
              <Wand2 size={16} />
            </Link>

            <AccountMenu unseenRelease={hasUnseenRelease} daily={daily} />
              </>
            )}
          </div>
        </header>

        {/* The Simple / Full note opens here, in the page's flow, so it never covers the page.
            Hidden below 640 with the switch itself. */}
        <div id={VIEW_HINT_SLOT_ID} className={`hidden px-3 sm:block md:px-5 ${daily ? 'xl:hidden' : ''}`} />

        {data.generatedFrom === 'demo' && (
          <div className="flex items-center justify-center gap-1.5 border-b border-accent-border/50 bg-accent-tint/60 px-3 py-1.5 text-center text-xs text-accent md:px-5">
            <span className="inline-flex h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
            <span className="sm:hidden">
              {dataSourceWords({ soloMode, generatedFrom: data.generatedFrom }).bannerShort}
            </span>
            <span className="hidden sm:inline">
              {dataSourceWords({ soloMode, generatedFrom: data.generatedFrom }).bannerLong}
            </span>
          </div>
        )}

        {data.unavailable && (
          <div className="border-b border-negative/40 bg-negative/10 px-3 py-1.5 text-center text-xs text-negative md:px-5">
            <Sentences headline="Live data is unavailable right now." lines={['Anything missing here is not an empty book.']} />
          </div>
        )}

        <OfflineBanner />

        {/* One page width for every page (walk 20 Dec: at 1280 the column sat at x 19, 58, 276, 366...):
            the laptop frames' column, 1120px centred with 24px inside, so pages start where Home does. */}
        <main id="main" tabIndex={-1} className="mx-auto min-h-[calc(100dvh-64px)] w-full max-w-[1120px] px-[16px] py-[12px] outline-none md:px-[24px] md:py-4">
          <DemoConversionCta />
          {data.unavailable && needsLiveData(pathname) ? <DataUnavailable what="your book and the latest scan" /> : children}
        </main>

        <footer className="flex flex-wrap items-center gap-x-2 border-t border-line px-3 py-2 text-xs text-ink-dim md:px-5">
          <span>Research only - not financial advice. Lyra never trades for you.</span>
          <LegalLinks className="inline-flex min-h-11 items-center px-2 underline underline-offset-2 transition hover:text-ink" />
        </footer>
      </div>

      <nav
        className="glass-chrome fixed bottom-0 left-0 right-0 z-30 border-t border-line xl:hidden"
        style={{
          paddingBottom: 'max(env(safe-area-inset-bottom), 14px)',
          paddingLeft: 'env(safe-area-inset-left)',
          paddingRight: 'env(safe-area-inset-right)',
        }}
        aria-label="Primary"
      >
        <div ref={navScrollRef} className="flex items-stretch px-[2px] pt-[6px]">
          {phoneItems.map((item) => (
            <Link
              href={item.href}
              key={item.href}
              aria-current={isActive(item.href) ? 'page' : undefined}
              className={`flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center gap-[2px] py-[7px] text-[12px] transition ${
                isActive(item.href) ? 'font-semibold text-blue-info' : 'text-ink-3 active:bg-panel'
              }`}
            >
              <item.icon size={18} strokeWidth={1.75} />
              <span className="whitespace-nowrap leading-[17px] tracking-tight">{item.short}</span>
            </Link>
          ))}
          <button
            type="button"
            onClick={() => openLauncher('chat')}
            aria-label="Ask Lyra"
            aria-haspopup="dialog"
            className="flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center gap-[2px] py-[7px] text-[12px] text-ink-3 transition active:bg-panel"
          >
            <Sparkles size={18} strokeWidth={1.75} />
            <span className="whitespace-nowrap leading-[17px] tracking-tight">Ask</span>
          </button>
          <button
            type="button"
            data-tour="explore"
            onClick={() => setExploreOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={exploreOpen}
            className={`flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center gap-[2px] py-[7px] text-[12px] transition ${
              phoneExploreActive ? 'font-semibold text-blue-info' : 'text-ink-3 active:bg-panel'
            }`}
          >
            <LayoutGrid size={18} strokeWidth={1.75} />
            <span className="whitespace-nowrap leading-[17px] tracking-tight">{exploreName}</span>
          </button>
        </div>
      </nav>

      {/* Explore drawer - every surface behind the daily-drivers, grouped by the job it does. Opens
          from the rail/bottom-bar Explore control; closes on backdrop, X, Escape, or navigation. */}
      {exploreOpen && (
        <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label={short ? exploreName : 'Explore all surfaces'}>
          {/* Click-away only: the panel's own Close is the one close button in the Tab order. */}
          <button type="button" tabIndex={-1} aria-label={`Close ${exploreName}`} className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={closeExplore} />
          <div
            ref={explorePanelRef}
            className="relative ml-auto flex h-full w-full max-w-[440px] flex-col border-l border-line-strong bg-ground shadow-2xl"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)', paddingRight: 'env(safe-area-inset-right)' }}
          >
            <div
              className="flex items-center gap-[12px] px-[16px] py-[12px]"
              style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}
            >
              {!customizing && <BrandLogo size={32} />}
              <h2 className="text-title font-bold tracking-tight text-ink-title">{customizing ? 'Customise your bar' : exploreName}</h2>
              {customizing && <span className="hidden text-xs text-ink-3 sm:inline">Drag to reorder, add or remove</span>}
              <div className="ml-auto flex items-center gap-2">
                {/* Customising the bar is a Full-view power: Simple pins its own bar and has
                    nothing to configure, which is the point of it. */}
                {!isSimple && (
                <button
                  type="button"
                  onClick={() => setCustomizing((c) => !c)}
                  className={`flex min-h-11 items-center gap-1 rounded-cell border px-2 text-xs font-medium transition ${
                    customizing
                      ? 'border-accent-border bg-accent-tint text-accent'
                      : 'border-line-strong bg-panel text-ink-2 hover:text-ink'
                  }`}
                >
                  <Pin size={12} />
                  {customizing ? 'Done' : 'Customise'}
                </button>
                )}
                <button
                  ref={exploreCloseRef}
                  type="button"
                  onClick={closeExplore}
                  aria-label="Close"
                  className="grid h-11 w-11 place-items-center rounded-full border border-line-strong bg-panel text-ink-2 transition hover:text-ink"
                >
                  <X size={ICON.body} />
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-[16px] pb-6 pt-0">
              {customizing ? (
                <NavCustomizer
                  items={exploreItems}
                  buckets={NAV_BUCKETS}
                  value={primaryHrefs}
                  min={MIN_PRIMARIES}
                  max={MAX_PRIMARIES}
                  onChange={applyPrimaries}
                  onReset={resetPrimaries}
                  isDefault={customPrimaries === null}
                />
              ) : (
                <ExploreMenu
                  items={menuItems}
                  buckets={NAV_BUCKETS}
                  isActive={isActive}
                  pinned={isSimple ? [] : primaryHrefs}
                  onNavigate={closeExplore}
                  yourFeedback={showYourFeedback}
                  onFeedback={() => {
                    closeExplore();
                    openLauncher('feedback');
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}

      <DualLauncher floating={!daily} pageFigures={pageFigures} />
      <RatingPrompt />
      <SetupReconfirm />
    </div>
  );
}
