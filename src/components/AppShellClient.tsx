'use client';
import { TAP } from '@/lib/tap';

import { ACCOUNT_BARS_NOTE } from '@/lib/format';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { DualLauncher } from '@/components/DualLauncher';
import { RatingPrompt } from '@/components/RatingPrompt';
import { DemoConversionCta } from '@/components/DemoConversionCta';
import { AiTrialSplash } from '@/components/AiTrialSplash';
import { SetupReconfirm } from '@/components/onboarding/SetupReconfirm';
import {
  ArrowLeftRight,
  BarChart3,
  Banknote,
  Bell,
  Bot,
  Bookmark,
  BriefcaseBusiness,
  CalendarDays,
  Calculator,
  ChevronDown,
  Coins,
  Trophy,
  Award,
  FileText,
  Gem,
  HeartPulse,
  FlaskConical,
  Gauge,
  GitCompare,
  Globe,
  GraduationCap,
  Landmark,
  Megaphone,
  Microscope,
  Network,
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
  type LucideIcon,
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
import { ViewModeToggle } from '@/components/simple/ViewModeToggle';
import { DEFAULT_VIEW_MODE, SHORT_NAV_HREFS, SHORT_NAV_NAMES, SIMPLE_NAV_HREFS, SIMPLE_NAV_NAMES, type ViewMode } from '@/lib/view-mode';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { openLauncher } from '@/lib/launcher-events';
import { BRIEFING_NAV_LABEL } from '@/lib/nav-labels';
import { dataSourceWords } from '@/lib/data-source-words';

// The full section map, grouped BY JOB (what you're trying to do), not by data type. A slim set of
// daily-drivers (`primary`) stays permanently on the rail / bottom bar; everything else lives one
// tap away in the grouped Explore drawer, so the ~30 research surfaces stop shouting at once. The
// cockpit-led Command page owns the first screen; Explore is the door to the depth behind it.
type NavItem = { href: string; label: string; short: string; icon: LucideIcon; bucket: NavBucketId; primary?: boolean; /** One line on what the page is for, shown in Simple view's menu. */ gloss?: string };
type NavBucketId = 'desk' | 'discover' | 'research' | 'practice' | 'learn';

const navItems: NavItem[] = [
  // YOUR DESK - what you own and act on
  { href: '/', label: 'Home', short: 'Home', icon: Gauge, bucket: 'desk', primary: true, gloss: 'Setups turning up, and how your book is doing' },
  { href: '/portfolio', label: 'Portfolio', short: 'Portfolio', icon: BriefcaseBusiness, bucket: 'desk', primary: true, gloss: 'What you own and how it is doing' },
  { href: '/watchlist', label: 'Watchlist', short: 'Watchlist', icon: Star, bucket: 'desk', primary: true, gloss: 'Names you follow, and the levels you set' },
  { href: '/plan', label: 'Trade Plan', short: 'Plan', icon: Target, bucket: 'desk', gloss: 'Size and cost for one name, from your own numbers' },
  { href: '/trades', label: 'Trade Log', short: 'Trades', icon: ReceiptText, bucket: 'desk', gloss: 'Every trade you have logged through Lyra' },
  { href: '/twin', label: 'Your Twin', short: 'Twin', icon: Fingerprint, bucket: 'desk', gloss: 'What Lyra has learned about how you trade' },
  // DISCOVER - find the next opportunity
  { href: '/radar', label: 'Signal Radar', short: 'Radar', icon: Radar, bucket: 'discover' },
  { href: '/small-caps', label: 'Small Caps', short: 'SmCaps', icon: Microscope, bucket: 'discover' },
  { href: '/emerging-winners', label: 'Emerging Winners', short: 'Winners', icon: Award, bucket: 'discover' },
  { href: '/themes', label: 'World Radar', short: 'Themes', icon: Globe, bucket: 'discover' },
  { href: '/smart-money', label: 'Smart Money', short: 'Smart $', icon: Banknote, bucket: 'discover' },
  { href: '/investors', label: 'Investor Radar', short: 'Funds', icon: Landmark, bucket: 'discover' },
  { href: '/ipos', label: 'IPO Radar', short: 'IPOs', icon: Rocket, bucket: 'discover' },
  { href: '/calendar', label: 'Calendar', short: 'Calendar', icon: CalendarDays, bucket: 'discover' },
  { href: '/wire', label: 'Live Wire', short: 'Wire', icon: Rss, bucket: 'discover' },
  { href: '/findings', label: 'Findings', short: 'Find', icon: Telescope, bucket: 'discover' },
  // RESEARCH - dig into the evidence
  { href: '/briefing', label: BRIEFING_NAV_LABEL, short: 'Brief', icon: Radio, bucket: 'research' },
  { href: '/updates', label: 'Updates', short: 'Updates', icon: Sunrise, bucket: 'research' },
  { href: '/intelligence', label: 'Intelligence', short: 'Intel', icon: Newspaper, bucket: 'research' },
  { href: '/filings', label: 'Filings & Evidence', short: 'Filings', icon: FileText, bucket: 'research' },
  { href: '/fundamentals', label: 'Fundamentals', short: 'Fundies', icon: BarChart3, bucket: 'research' },
  { href: '/supply-chain', label: 'Supply Chain', short: 'Chain', icon: Workflow, bucket: 'research' },
  { href: '/comparison', label: 'Comparison Lab', short: 'Compare', icon: GitCompare, bucket: 'research' },
  { href: '/charts', label: 'Charts', short: 'Charts', icon: PieChart, bucket: 'research' },
  { href: '/graph', label: 'Investigation Graph', short: 'Graph', icon: Network, bucket: 'research' },
  { href: '/awards', label: 'Gov Awards', short: 'Awards', icon: ScrollText, bucket: 'research' },
  { href: '/flows', label: 'Capital Flows', short: 'Flows', icon: ArrowLeftRight, bucket: 'research' },
  { href: '/commodities', label: 'Commodities', short: 'Commod', icon: Gem, bucket: 'research' },
  { href: '/economy', label: 'Australian Economy', short: 'Economy', icon: HeartPulse, bucket: 'research' },
  { href: '/data', label: 'Stored data', short: 'Data', icon: BarChart3, bucket: 'research', gloss: 'Market events, event risks, fundamentals and valuation figures, as stored' },
  // PRACTICE - test ideas with no real money
  { href: '/paper-bot', label: 'Paper Bot', short: 'Paper Bot', icon: Bot, bucket: 'practice', primary: true },
  { href: '/simulation', label: 'Simulation Lab', short: 'Simulate', icon: Calculator, bucket: 'practice' },
  { href: '/strategy-lab', label: 'Strategy Lab', short: 'Strategy', icon: FlaskConical, bucket: 'practice' },
  { href: '/track-record', label: 'Track Record', short: 'Record', icon: Trophy, bucket: 'practice' },
  { href: '/calculators', label: 'Calculators', short: 'Calc', icon: Coins, bucket: 'practice' },
  // LEARN & SET UP
  // Live trading is the real-money desk, switched off, so it does not sit under "no real money" (audit V4-034, V4-046).
  { href: '/trading', label: 'Live trading (switched off)', short: 'Live (off)', icon: ShieldCheck, bucket: 'learn' },
  { href: '/education', label: 'Education', short: 'Learn', icon: GraduationCap, bucket: 'learn' },
  { href: '/settings', label: 'Settings', short: 'Settings', icon: SlidersHorizontal, bucket: 'learn', gloss: 'Your view, navigation and the names Lyra scans' },
  { href: '/saved', label: 'Saved', short: 'Saved', icon: Bookmark, bucket: 'learn' },
  { href: '/whats-new', label: "What's New", short: 'New', icon: Sparkles, bucket: 'learn' },
  { href: '/models', label: 'Models', short: 'Models', icon: BrainCircuit, bucket: 'learn' },
];

// The phone bar: the screens a trader opens every day, one tap each, plus Ask and Explore. A bar
// the reader customised in Full view is theirs and is used instead. Desktop keeps its own rail.
const PHONE_NAV_HREFS = ['/', '/watchlist', '/portfolio', '/updates'];

// Each job gets a Lyra accent - the drawer reads in colour, not a grey wall, and the colour codes the
// job so the eye learns "amber = my desk, blue = discover, violet = research, green = practice".
// Expressed as token vars (nearest token per lyra-ux/TOKENS.md) so the shell carries no ad-hoc hex.
const NAV_BUCKETS: { id: NavBucketId; label: string; blurb: string; color: string }[] = [
  { id: 'desk', label: 'Your desk', blurb: 'What you own and act on', color: 'var(--lyra-accent)' },
  { id: 'discover', label: 'Discover', blurb: 'Find the next opportunity', color: 'var(--lyra-blue-info)' },
  { id: 'research', label: 'Research', blurb: 'Dig into the evidence', color: 'var(--lyra-pending)' },
  { id: 'practice', label: 'Practice', blurb: 'Test ideas with no real money', color: 'var(--lyra-positive)' },
  { id: 'learn', label: 'Learn & set up', blurb: 'Get better, tune the rules', color: 'var(--lyra-negative-soft)' },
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
}

/**
 * The interactive shell. Render it through `AppShell` (the server wrapper in ./AppShell), which
 * resolves the view mode; import this directly only where there is no request to read (tests).
 */
export function AppShellClient({ data, children, viewMode = DEFAULT_VIEW_MODE, shortNav = false, signedOut = false, showBriefingInExplore = true }: AppShellProps) {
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
  // Simple view's menu opens on the six desk pages; the rest wait under "More tools" (audit V4-033).
  const [moreTools, setMoreTools] = useState(false);
  const closeExplore = () => {
    setExploreOpen(false);
    setCustomizing(false);
    setMoreTools(false);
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
  const primaryHrefs: string[] = short
    ? [...SHORT_NAV_HREFS]
    : isSimple
      ? [...SIMPLE_NAV_HREFS]
      : (customPrimaries ?? DEFAULT_PRIMARY_HREFS);
  const named = (item: NavItem): NavItem => {
    const name = short ? SHORT_NAV_NAMES[item.href] : isSimple ? SIMPLE_NAV_NAMES[item.href] : undefined;
    return name ? { ...item, label: name, short: name } : item;
  };
  const exploreName = short ? 'Research' : 'Explore';
  // Simple view folds the menu; the page you are on is never hidden behind the fold. The short
  // bar's "Research" promises every other page one tap away, so it is not folded.
  const foldMenu = isSimple && !short;
  const exploreItems = showBriefingInExplore ? navItems : navItems.filter(({ href }) => href !== '/briefing');
  const activeInMore = exploreItems.some((item) => item.bucket !== 'desk' && isActive(item.href));
  const moreShown = moreTools || activeInMore;
  const moreCount = exploreItems.filter((item) => item.bucket !== 'desk').length;
  const primaryItems = primaryHrefs.map((href) => NAV_BY_HREF.get(href)).filter((i): i is NavItem => Boolean(i)).map(named);

  const phoneHrefs = short ? primaryHrefs : !isSimple && customPrimaries ? customPrimaries : PHONE_NAV_HREFS;
  const phoneItems = phoneHrefs.map((href) => NAV_BY_HREF.get(href)).filter((i): i is NavItem => Boolean(i)).map(named);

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

  const exploreActive = !primaryItems.some((item) => isActive(item.href));
  const phoneExploreActive = !phoneItems.some((item) => isActive(item.href));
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
        <footer className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-2 border-t border-line px-3 py-2 text-[10px] text-ink-dim md:px-5">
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
              <span data-rail-label className="max-w-full truncate text-[11px] leading-none">{item.short}</span>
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
              <span data-rail-label className="max-w-full truncate text-[11px] leading-none">Ask</span>
            </button>
          )}
          <span aria-hidden className="mb-1 mt-1 h-px w-7 shrink-0 bg-line" />
          <button
            type="button"
            onClick={() => setExploreOpen(true)}
            title={short ? exploreName : 'Explore everything'}
            aria-haspopup="dialog"
            aria-expanded={exploreOpen}
            className={`group relative flex min-h-11 w-16 flex-col items-center justify-center gap-0.5 rounded-cell py-1 transition ${
              exploreActive ? 'bg-accent-tint text-accent ring-1 ring-accent/40' : 'text-ink-2 hover:bg-panel'
            }`}
          >
            <LayoutGrid size={18} className={exploreActive ? undefined : 'opacity-75 transition group-hover:opacity-100'} />
            <span data-rail-label className="max-w-full truncate text-[11px] leading-none">{short ? exploreName : 'Explore'}</span>
          </button>
        </nav>
      </aside>

      <div className="xl:pl-[72px]">
        <header
          className="glass-chrome sticky top-0 z-20 border-b border-line"
          style={{ paddingTop: 'env(safe-area-inset-top)' }}
        >
          {/* Up to 1024px the header is tight: a tablet (768) left the search 1px wide (row 641), so the
                compact logo, a smaller gap and the time alone in the scan chip make room for it. */}
          <div className="flex h-14 items-center gap-1.5 px-3 sm:gap-3 md:px-5 md:max-lg:gap-2">
            <Link href="/" aria-label="Lyra home" className={`hidden min-w-[150px] items-center lg:flex ${TAP}`}>
              <BrandLogo size={26} showWordmark />
            </Link>
            <Link href="/" aria-label="Lyra home" className="flex min-h-11 min-w-11 shrink-0 items-center justify-center lg:hidden">
              <BrandLogo size={24} />
            </Link>
            <TickerQuickSearch />

            {/* Market status: honest about demo vs live vs stale. Green pulse when the scan is
                live and fresh; amber static DEMO chip on sample data; amber/red "Stale" chip
                when the last scan failed/skipped or is older than ~2x the scan cadence, so a
                dead cron never keeps a confident green badge. */}
            {signedOut ? null : data.generatedFrom === 'demo' && soloMode ? null : data.generatedFrom === 'demo' ? (
              <span
                title="Demo data - illustrative sample signals, not a live market scan"
                className="hidden items-center gap-1.5 rounded-cell border border-accent-border/60 bg-accent-tint px-2 py-1.5 text-[11px] font-medium text-accent sm:flex"
              >
                <span className="inline-flex h-2 w-2 rounded-full bg-accent" />
                DEMO <DataMark kind="sample" />
              </span>
            ) : data.unavailable ? (
              <span
                title="Live data could not be loaded"
                className="hidden items-center gap-1.5 rounded-cell border border-negative/40 bg-negative/10 px-2 py-1.5 text-[11px] font-medium text-negative sm:flex"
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
                    className={`hidden items-center gap-1.5 rounded-cell border px-2 py-1.5 text-[11px] font-medium sm:flex ${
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
                  className="hidden items-center gap-1.5 rounded-cell border border-positive/40 bg-positive-tint px-2 py-1.5 text-[11px] font-medium text-positive sm:flex"
                >
                  <span className="inline-flex h-2 w-2 rounded-full bg-positive" />
                  <span className="sm:max-lg:hidden">Scanned</span>
                  {/* Held width: the time arrives after load and must not push the header along. */}
                  <span className="inline-block min-w-[5.25rem] whitespace-nowrap">{ago(data.latestRun.finishedAt)}</span>
                </span>
              );
            })()}

            {/* The one switch between the calm front door and the full desk. Hidden on the
                narrowest screens where the header has no room - the Explore drawer carries
                it there instead. */}
            <span className="hidden sm:inline-flex">
              <ViewModeToggle mode={viewMode} />
            </span>

            {/* Row 520, A8: a phone bar is logo, search and account. Below 640px the alert pill and the
                Live Wire bell step out of the bar; the account menu carries both (its button opens on
                the alert mode, and it lists Live Wire). */}
            {!signedOut && (
              <span className="hidden sm:contents">
            <AlertStatusBadge />

            {/* Live Wire shortcut - the feed is one tap from anywhere. The icon has no
                status dot: a green dot looked like another unread notice on a phone. */}
            <Link
              href="/wire"
              title="Live Wire - the live signal feed"
              aria-label="Live Wire"
              className={`relative grid h-11 w-11 shrink-0 place-items-center rounded-cell border border-line-strong bg-panel text-ink-2 transition hover:border-positive/40 hover:text-positive sm:h-9 sm:w-9 ${TAP}`}
            >
              <Bell size={16} />
            </Link>
              </span>
            )}

            {/* Megaphone -> in-product changelog (Wiz pattern). Amber dot = an UNSEEN release.
                Not on a phone: the bar has no room for it there (it cut the search box to
                "Search a"), and the account menu already carries "What's new" - with this dot on
                its button there, so an unseen release is still signalled. */}
            <Link
              href="/whats-new"
              title="What's new"
              aria-label="What's new"
              className={`relative hidden h-9 w-9 shrink-0 place-items-center rounded-cell border border-line-strong bg-panel text-ink-2 transition hover:text-ink md:grid ${TAP}`}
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
              className={`hidden h-9 w-9 shrink-0 place-items-center rounded-cell border border-line-strong bg-panel text-ink-2 transition hover:text-ink md:grid ${TAP}`}
            >
              <Wand2 size={16} />
            </Link>

            <AccountMenu unseenRelease={hasUnseenRelease} />
              </>
            )}
          </div>
        </header>

        {data.generatedFrom === 'demo' && (
          <div className="flex items-center justify-center gap-1.5 border-b border-accent-border/50 bg-accent-tint/60 px-3 py-1.5 text-center text-[11px] text-accent md:px-5">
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
          <div className="border-b border-negative/40 bg-negative/10 px-3 py-1.5 text-center text-[11px] text-negative md:px-5">
            Live data is unavailable right now. Anything missing here is not an empty book.
          </div>
        )}

        <OfflineBanner />

        <main id="main" tabIndex={-1} className="px-3 py-2.5 outline-none md:px-5 md:py-4">
          <DemoConversionCta />
          {data.unavailable && needsLiveData(pathname) ? <DataUnavailable what="your book and the latest scan" /> : children}
        </main>

        <footer className="flex flex-wrap items-center gap-x-2 border-t border-line px-3 py-2 text-[10px] text-ink-dim md:px-5">
          <span>Research only - not financial advice. Lyra never trades for you.</span>
          <LegalLinks className="inline-flex min-h-11 items-center px-2 underline underline-offset-2 transition hover:text-ink" />
        </footer>
      </div>

      <nav
        className="glass-chrome fixed bottom-0 left-0 right-0 z-30 border-t border-line xl:hidden"
        style={{
          paddingBottom: 'calc(env(safe-area-inset-bottom) + 10px)',
          paddingLeft: 'env(safe-area-inset-left)',
          paddingRight: 'env(safe-area-inset-right)',
        }}
        aria-label="Primary"
      >
        <div ref={navScrollRef} className="flex items-stretch gap-0.5 px-1.5 pt-2 pb-1">
          {phoneItems.map((item, i) => (
            <Link
              href={item.href}
              key={item.href}
              aria-current={isActive(item.href) ? 'page' : undefined}
              className={`flex flex-1 flex-col items-center gap-1 rounded-cell px-0.5 py-1.5 text-[10px] font-medium transition ${
                isActive(item.href) ? 'bg-accent-tint text-accent ring-1 ring-accent/40' : 'text-ink-3 active:bg-panel'
              }`}
            >
              <item.icon size={20} style={isActive(item.href) ? undefined : { color: rampColor(i) }} className={isActive(item.href) ? undefined : 'opacity-80'} />
              <span className="whitespace-nowrap leading-none tracking-tight">{item.short}</span>
            </Link>
          ))}
          <button
            type="button"
            onClick={() => openLauncher('chat')}
            aria-label="Ask Lyra"
            aria-haspopup="dialog"
            className="flex flex-1 flex-col items-center gap-1 rounded-cell px-0.5 py-1.5 text-[10px] font-medium text-ink-3 transition active:bg-panel"
          >
            <Sparkles size={20} className="text-pending" />
            <span className="whitespace-nowrap leading-none tracking-tight">Ask</span>
          </button>
          <button
            type="button"
            onClick={() => setExploreOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={exploreOpen}
            className={`flex flex-1 flex-col items-center gap-1 rounded-cell px-0.5 py-1.5 text-[10px] font-medium transition ${
              phoneExploreActive ? 'bg-accent-tint text-accent ring-1 ring-accent/40' : 'text-ink-3 active:bg-panel'
            }`}
          >
            <LayoutGrid size={20} className={phoneExploreActive ? undefined : 'opacity-80'} />
            <span className="whitespace-nowrap leading-none tracking-tight">{exploreName}</span>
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
            className="glass-chrome relative ml-auto flex h-full w-full max-w-md flex-col border-l border-line shadow-2xl"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)', paddingRight: 'env(safe-area-inset-right)' }}
          >
            <div
              className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:flex-nowrap"
              style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
            >
              {customizing ? <Pin size={16} className="text-accent" /> : <LayoutGrid size={16} className="text-accent" />}
              <h2 className="text-sm font-semibold text-ink">{customizing ? 'Customise your bar' : exploreName}</h2>
              <span className="hidden text-[11px] text-ink-3 sm:inline">
                {customizing ? 'Drag to reorder, add or remove' : 'everything behind your desk'}
              </span>
              <div className="ml-auto flex items-center gap-2 max-sm:w-full max-sm:justify-end max-sm:gap-0.5">
                {/* Mobile home for the density switch - the header hides it under sm. */}
                <span className="inline-flex sm:hidden">
                  <ViewModeToggle mode={viewMode} />
                </span>
                {/* Customising the bar is a Full-view power: Simple pins its own bar and has
                    nothing to configure, which is the point of it. */}
                {!isSimple && (
                <button
                  type="button"
                  onClick={() => setCustomizing((c) => !c)}
                  className={`flex items-center gap-1 rounded-cell border px-2 py-1 text-[11px] font-medium transition max-sm:min-h-11 max-sm:text-xs ${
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
                  className="grid h-8 w-8 place-items-center rounded-cell border border-line-strong bg-panel text-ink-2 transition hover:text-ink max-sm:h-11 max-sm:w-11"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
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
                <div className="space-y-4">
                  {/* Phones have no floating pill, so feedback is reached from here. */}
                  <button
                    type="button"
                    onClick={() => {
                      closeExplore();
                      openLauncher('feedback');
                    }}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-cell border border-line-strong bg-panel text-sm text-ink-2 xl:hidden"
                  >
                    <Megaphone size={15} className="text-accent" /> Send feedback
                  </button>
                  {NAV_BUCKETS.filter((bucket) => !foldMenu || bucket.id === 'desk' || moreShown).map((bucket) => (
                    <div key={bucket.id}>
                      <div className="mb-1.5 flex items-center gap-2">
                        <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: bucket.color }} />
                        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] max-sm:text-xs max-sm:tracking-[0.1em]" style={{ color: bucket.color }}>
                          {bucket.label}
                        </p>
                        <p className="truncate text-[10px] text-ink-dim max-sm:text-xs max-sm:text-ink-3">{bucket.blurb}</p>
                      </div>
                      {/* Simple view's six: one row each, with a line on what the page is for. */}
                      <div className={foldMenu && bucket.id === 'desk' ? 'grid gap-1.5' : 'grid grid-cols-2 gap-1.5'}>
                        {exploreItems
                          .filter((item) => item.bucket === bucket.id)
                          .map((item) => {
                            const active = isActive(item.href);
                            const onBar = primaryHrefs.includes(item.href);
                            const gloss = foldMenu ? item.gloss : undefined;
                            return (
                              <Link
                                key={item.href}
                                href={item.href}
                                onClick={closeExplore}
                                aria-current={active ? 'page' : undefined}
                                className={`flex items-center gap-2 rounded-cell border px-2.5 py-2 text-[12px] transition max-sm:min-h-11 ${
                                  active
                                    ? 'border-accent-border bg-accent-tint text-accent'
                                    : 'border-line bg-panel-deep text-ink-2 hover:border-line-strong hover:bg-panel'
                                }`}
                              >
                                <item.icon
                                  size={15}
                                  className="shrink-0"
                                  style={active ? undefined : { color: bucket.color, opacity: 0.9 }}
                                />
                                {gloss ? (
                                  <span className="min-w-0">
                                    <span className="block text-sm font-semibold text-ink">{named(item).label}</span>
                                    <span className="block text-xs leading-snug text-ink-2">{gloss}</span>
                                  </span>
                                ) : (
                                  <span className="truncate">{named(item).label}</span>
                                )}
                                {/* A pin marks a page on your own bar. Simple view pins its own, so it shows none. */}
                                {onBar && !active && !isSimple && <Pin size={11} className="ml-auto shrink-0 text-accent" />}
                              </Link>
                            );
                          })}
                      </div>
                      {foldMenu && bucket.id === 'desk' && !activeInMore && (
                        <button
                          type="button"
                          aria-expanded={moreTools}
                          onClick={() => setMoreTools((open) => !open)}
                          className="mt-3 flex min-h-11 w-full items-center justify-between gap-2 rounded-cell border border-line-strong bg-panel px-3 text-sm font-semibold text-ink"
                        >
                          <span>
                            More tools <span className="font-normal text-ink-2">({moreCount})</span>
                          </span>
                          <ChevronDown size={16} aria-hidden className={`shrink-0 text-ink-3 transition ${moreTools ? 'rotate-180' : ''}`} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <DualLauncher />
      <RatingPrompt />
      <AiTrialSplash />
      <SetupReconfirm />
    </div>
  );
}
